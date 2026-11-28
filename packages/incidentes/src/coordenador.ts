import { JANELA_PADRAO_MS, agruparEventos, janelasSeTocam, resumirIncidente } from "./agrupar";
import { prioridade, tipoMaisGrave } from "./prioridade";
import type { EventoAgrupavel, Incidente } from "./tipos";

/**
 * Storage the coordinator needs. Production uses `repositorioDoBanco(db, fonte)`
 * from `@repo/incidentes/db`; tests use an in-memory one.
 */
export interface RepositorioIncidentes {
  /** Events the coordinator has not grouped yet (`id_incidente` is null). */
  eventosSemIncidente(): Promise<EventoAgrupavel[]>;
  /** Incidents still in play (status `aberto` or `triado`), which new events may join. */
  incidentesAtivos(): Promise<Incidente[]>;
  /** Events of these incidents, in one round trip (each tagged with its incident). */
  eventosDosIncidentes(idsIncidentes: string[]): Promise<(EventoAgrupavel & { idIncidente: string })[]>;
  /** Stores a new incident and returns its id. */
  criarIncidente(dados: Omit<Incidente, "id">): Promise<string>;
  atualizarIncidente(idIncidente: string, dados: Partial<Omit<Incidente, "id">>): Promise<void>;
  /** Sets `eventos.id_incidente` for these events. */
  vincularEventos(idIncidente: string, idsEventos: string[]): Promise<void>;
}

export interface OpcoesCoordenador {
  repo: RepositorioIncidentes;
  /**
   * Runs the triage agent on one event (the caller wires `triarEvento` and
   * stores the `triagens` row). Omit it to only group.
   */
  triar?: (idEvento: string) => Promise<void>;
  janelaMs?: number;
  /** Max triages per run (highest priority first); the rest stay `aberto`. */
  limiteTriagens?: number;
}

export interface ResultadoCoordenador {
  criados: string[];
  atualizados: string[];
  triados: { idIncidente: string; idEvento: string }[];
  falhasTriagem: { idIncidente: string; idEvento: string; erro: string }[];
}

/**
 * The event sent to triage: one of the incident's main (most severe) type, so
 * the triage judges what the operator sees on the card; among those, highest
 * detector confidence, earliest on ties.
 */
export function eventoRepresentativo(evs: EventoAgrupavel[]): EventoAgrupavel {
  const principal = tipoMaisGrave(evs);
  return evs.filter((e) => e.tipo === principal).sort(
    (a, b) =>
      b.confianca - a.confianca ||
      a.detectadoEm.getTime() - b.detectadoEm.getTime() ||
      a.idEvento.localeCompare(b.idEvento),
  )[0];
}

/**
 * Deterministic incident coordinator (ADR 0006, row 11: grouping is a rule,
 * not an agent decision).
 *
 * 1. Loads the events with no incident and groups them by trecho + window.
 * 2. Each group joins an active incident on the same trecho whose window it
 *    touches (recomputing window, lines, main type and priority), or becomes
 *    a new incident with status `aberto`.
 * 3. Links the events (`eventos.id_incidente`).
 * 4. For each incident still `aberto` (new, or left over by an earlier run's
 *    limit or a failed triage), triages its most confident event through the
 *    injected `triar` and marks it `triado`. A failed triage leaves it
 *    `aberto`, so the next run retries it.
 */
export async function coordenar(opts: OpcoesCoordenador): Promise<ResultadoCoordenador> {
  const { repo, triar } = opts;
  const janelaMs = opts.janelaMs ?? JANELA_PADRAO_MS;
  const resultado: ResultadoCoordenador = { criados: [], atualizados: [], triados: [], falhasTriagem: [] };

  const soltos = await repo.eventosSemIncidente();
  const porId = new Map(soltos.map((e) => [e.idEvento, e]));

  // Incidents this run may merge into, with their events, kept in memory so
  // several groups can land on the same incident.
  const ativos: { inc: Incidente; eventos: EventoAgrupavel[]; novo: boolean }[] = [];
  const incs = await repo.incidentesAtivos();
  const porIncidente = new Map<string, EventoAgrupavel[]>();
  for (const { idIncidente, ...e } of await repo.eventosDosIncidentes(incs.map((i) => i.id))) {
    porIncidente.set(idIncidente, [...(porIncidente.get(idIncidente) ?? []), e]);
  }
  for (const inc of incs) ativos.push({ inc, eventos: porIncidente.get(inc.id) ?? [], novo: false });
  ativos.sort((a, b) => a.inc.janelaInicio.getTime() - b.inc.janelaInicio.getTime());

  const criados = new Set<string>();
  const atualizados = new Set<string>();

  for (const rascunho of agruparEventos(soltos, { janelaMs })) {
    const novos = rascunho.idsEventos.map((id) => porId.get(id)!);
    const alvo = ativos.find((a) => janelasSeTocam(rascunho, a.inc, janelaMs));

    if (alvo) {
      alvo.eventos = [...alvo.eventos, ...novos];
      const r = resumirIncidente(alvo.inc.trecho, alvo.eventos);
      const campos = {
        janelaInicio: r.janelaInicio,
        janelaFim: r.janelaFim,
        tipoPrincipal: r.tipoPrincipal,
        servicos: r.servicos,
        prioridade: prioridade(r, alvo.eventos),
      };
      alvo.inc = { ...alvo.inc, ...campos };
      await repo.atualizarIncidente(alvo.inc.id, campos);
      await repo.vincularEventos(alvo.inc.id, rascunho.idsEventos);
      if (!alvo.novo) atualizados.add(alvo.inc.id);
      continue;
    }

    const dados: Omit<Incidente, "id"> = {
      trecho: rascunho.trecho,
      janelaInicio: rascunho.janelaInicio,
      janelaFim: rascunho.janelaFim,
      tipoPrincipal: rascunho.tipoPrincipal,
      servicos: rascunho.servicos,
      prioridade: prioridade(rascunho, novos),
      status: "aberto",
    };
    const id = await repo.criarIncidente(dados);
    await repo.vincularEventos(id, rascunho.idsEventos);
    ativos.push({ inc: { id, ...dados }, eventos: novos, novo: true });
    criados.add(id);
  }

  resultado.criados = [...criados];
  resultado.atualizados = [...atualizados];
  if (!triar) return resultado;

  const paraTriar = ativos
    .filter((a) => a.inc.status === "aberto")
    .sort((a, b) => b.inc.prioridade - a.inc.prioridade)
    .slice(0, opts.limiteTriagens ?? Number.POSITIVE_INFINITY);

  // Triages run concurrently (each is several model calls), so a batch takes
  // about as long as one; results are reported in priority order.
  const desfechos = await Promise.allSettled(
    paraTriar.map(async ({ inc, eventos }) => {
      const { idEvento } = eventoRepresentativo(eventos);
      try {
        await triar(idEvento);
      } catch (e) {
        throw { idIncidente: inc.id, idEvento, erro: e instanceof Error ? e.message : String(e) };
      }
      await repo.atualizarIncidente(inc.id, { status: "triado" });
      return { idIncidente: inc.id, idEvento };
    }),
  );
  for (const d of desfechos) {
    if (d.status === "fulfilled") resultado.triados.push(d.value);
    else resultado.falhasTriagem.push(d.reason as ResultadoCoordenador["falhasTriagem"][number]);
  }
  return resultado;
}
