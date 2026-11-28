/**
 * Availability rule in the operator queue (#56, ADR 0004): at simulated
 * instant T the operator only sees, groups and triages events detected at or
 * before T. The detector runs over the whole replay window at once, so the
 * tables hold events "from the future" of the clock; these helpers hide them.
 */
import { resumirIncidente } from "./agrupar";
import type { RepositorioIncidentes } from "./coordenador";
import { prioridade } from "./prioridade";
import type { EventoAgrupavel, Incidente } from "./tipos";

const visivel = (T: number) => (e: Pick<EventoAgrupavel, "detectadoEm">) => e.detectadoEm.getTime() <= T;

/**
 * Wraps a repository so the coordinator only groups and triages what is
 * visible at T: ungrouped events up to T, incidents that started up to T and
 * only their events up to T (so the representative event is never future).
 */
export function repositorioNoInstante(repo: RepositorioIncidentes, T: number): RepositorioIncidentes {
  return {
    ...repo,
    eventosSemIncidente: async () => (await repo.eventosSemIncidente()).filter(visivel(T)),
    incidentesAtivos: async () => (await repo.incidentesAtivos()).filter((i) => i.janelaInicio.getTime() <= T),
    eventosDosIncidentes: async (ids) => (await repo.eventosDosIncidentes(ids)).filter(visivel(T)),
  };
}

type ComEventos<E extends EventoAgrupavel> = Incidente & {
  eventos: E[];
  triagem: { idEvento: string } | null;
};

/**
 * The queue as seen at T: each incident keeps only its events up to T, with
 * window, lines, main type and priority recomputed from them; incidents with
 * no visible event and triages of a future event are dropped. Still-open
 * incidents first, then by priority.
 */
export function filaNoInstante<E extends EventoAgrupavel, I extends ComEventos<E>>(fila: I[], T: number): I[] {
  const ativo = (i: Incidente) => (i.status === "aberto" || i.status === "triado" ? 0 : 1);
  return fila
    .flatMap((i) => {
      const eventos = i.eventos.filter(visivel(T));
      if (!eventos.length) return [];
      const r = resumirIncidente(i.trecho, eventos);
      const triagem = i.triagem && eventos.some((e) => e.idEvento === i.triagem!.idEvento) ? i.triagem : null;
      return [
        {
          ...i,
          eventos,
          triagem,
          janelaInicio: r.janelaInicio,
          janelaFim: r.janelaFim,
          tipoPrincipal: r.tipoPrincipal,
          servicos: r.servicos,
          prioridade: prioridade(r, eventos),
        },
      ];
    })
    .sort((a, b) => ativo(a) - ativo(b) || b.prioridade - a.prioridade || b.janelaFim.getTime() - a.janelaFim.getTime());
}
