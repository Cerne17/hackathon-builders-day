import type { eventos, incidentes } from "@repo/db/schema";

/** An `eventos` row as the coordinator sees it (only the fields it needs). */
export type EventoAgrupavel = Pick<
  typeof eventos.$inferSelect,
  "idEvento" | "detectadoEm" | "tipo" | "servico" | "idVeiculo" | "stopId" | "confianca"
> & { escopoTrecho?: string | null };

export type TipoEvento = EventoAgrupavel["tipo"];

export type StatusIncidente = (typeof incidentes.$inferSelect)["status"];

/** Incident draft produced by grouping, before it is stored. */
export interface RascunhoIncidente {
  trecho: string;
  janelaInicio: Date;
  janelaFim: Date;
  tipoPrincipal: TipoEvento;
  /** Distinct lines, sorted. */
  servicos: string[];
  idsEventos: string[];
}

/** Fields of an `incidentes` row the coordinator reads and writes. */
export interface Incidente {
  id: string;
  trecho: string;
  janelaInicio: Date;
  janelaFim: Date;
  tipoPrincipal: TipoEvento;
  servicos: string[];
  prioridade: number;
  status: StatusIncidente;
}
