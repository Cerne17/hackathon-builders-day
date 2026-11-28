import { tipoMaisGrave } from "./prioridade";
import type { EventoAgrupavel, RascunhoIncidente } from "./tipos";

/** Default grouping window: events on a stretch at most 10 min apart join one incident. */
export const JANELA_PADRAO_MS = 10 * 60 * 1000;

export interface OpcoesAgrupamento {
  /** Max gap between consecutive events of one incident on a stretch. */
  janelaMs?: number;
}

/**
 * Grouping key ("trecho") of an event: its stop when the detector set one;
 * otherwise the line itself (`servico:<x>`), since without a stop the only
 * safe link between two events is the line they belong to.
 */
export function trechoDoEvento(e: Pick<EventoAgrupavel, "stopId" | "servico" | "escopoTrecho">): string {
  const local = e.stopId || `servico:${e.servico}`;
  return e.escopoTrecho ? `${e.escopoTrecho}/${local}` : local;
}

export const localDoTrecho = (trecho: string) => trecho.startsWith("smtr/") ? trecho.split("/").slice(4).join("/") : trecho;

/** Builds the draft fields of an incident from its events (assumed non-empty, one trecho). */
export function resumirIncidente(trecho: string, evs: EventoAgrupavel[]): RascunhoIncidente {
  const tempos = evs.map((e) => e.detectadoEm.getTime());
  return {
    trecho,
    janelaInicio: new Date(Math.min(...tempos)),
    janelaFim: new Date(Math.max(...tempos)),
    tipoPrincipal: tipoMaisGrave(evs),
    servicos: [...new Set(evs.map((e) => e.servico))].sort(),
    idsEventos: evs.map((e) => e.idEvento),
  };
}

/**
 * Groups events into incident drafts: same trecho, and each event at most
 * `janelaMs` after the previous one (a sliding window, so a long run of
 * close events on one stretch stays a single incident). Lines are mixed
 * freely: several lines failing at one stop is exactly what an incident is.
 *
 * Pure and deterministic: the output is sorted by window start, then trecho.
 */
export function agruparEventos(
  eventos: EventoAgrupavel[],
  opts: OpcoesAgrupamento = {},
): RascunhoIncidente[] {
  const janela = opts.janelaMs ?? JANELA_PADRAO_MS;
  const porTrecho = new Map<string, EventoAgrupavel[]>();
  for (const e of eventos) {
    const k = trechoDoEvento(e);
    const lista = porTrecho.get(k);
    if (lista) lista.push(e);
    else porTrecho.set(k, [e]);
  }

  const rascunhos: RascunhoIncidente[] = [];
  for (const [trecho, lista] of porTrecho) {
    const ordenados = [...lista].sort(
      (a, b) =>
        a.detectadoEm.getTime() - b.detectadoEm.getTime() || a.idEvento.localeCompare(b.idEvento),
    );
    let grupo: EventoAgrupavel[] = [];
    for (const e of ordenados) {
      const ultimo = grupo[grupo.length - 1];
      if (ultimo && e.detectadoEm.getTime() - ultimo.detectadoEm.getTime() > janela) {
        rascunhos.push(resumirIncidente(trecho, grupo));
        grupo = [];
      }
      grupo.push(e);
    }
    if (grupo.length) rascunhos.push(resumirIncidente(trecho, grupo));
  }

  return rascunhos.sort(
    (a, b) => a.janelaInicio.getTime() - b.janelaInicio.getTime() || a.trecho.localeCompare(b.trecho),
  );
}

/**
 * True when a draft and an existing incident on the same trecho are close
 * enough to be one incident: their windows overlap or sit within `janelaMs`.
 */
export function janelasSeTocam(
  a: { trecho: string; janelaInicio: Date; janelaFim: Date },
  b: { trecho: string; janelaInicio: Date; janelaFim: Date },
  janelaMs = JANELA_PADRAO_MS,
): boolean {
  return (
    a.trecho === b.trecho &&
    a.janelaInicio.getTime() <= b.janelaFim.getTime() + janelaMs &&
    b.janelaInicio.getTime() <= a.janelaFim.getTime() + janelaMs
  );
}
