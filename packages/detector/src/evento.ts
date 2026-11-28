import { escaparCsv } from "./csv";
import { LIMIARES } from "./limiares";

/** Same values as the `tipo_evento` enum in packages/db. */
export type TipoEvento = "atraso" | "viagem_nao_saiu" | "desvio" | "comboio" | "buraco" | "gps_mudo";

/** A candidate event, shaped like a row of `modelo-eventos.csv`. */
export type Evento = {
  idEvento: string;
  /** ISO UTC. Never after the simulated instant that produced it. */
  detectadoEm: string;
  tipo: TipoEvento;
  servico: string;
  idVeiculo: string | null;
  stopId: string | null;
  descricao: string;
  evidencia: string;
  confianca: number;
  modeloDetector: string;
};

/** Column order of `referencias/modelo-eventos.csv`. */
export const COLUNAS_EVENTOS = [
  "id_evento",
  "detectado_em",
  "tipo",
  "servico",
  "id_veiculo",
  "stop_id",
  "descricao",
  "evidencia",
  "confianca",
  "modelo_detector",
] as const;

/** FNV-1a, two seeds: a short, stable, dependency-free id. */
function hash(s: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 15);
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0").slice(0, 4);
}

/** Deterministic id: the same detection on the same data always gets the same id. */
export function idDoEvento(e: Omit<Evento, "idEvento" | "descricao" | "evidencia" | "confianca">, chave: string): string {
  return `ev-${hash([e.tipo, e.servico, e.idVeiculo ?? "", e.stopId ?? "", e.detectadoEm, e.modeloDetector, chave].join("|"))}`;
}

export function eventosParaCsv(eventos: Evento[]): string {
  const linhas = eventos.map((e) =>
    [
      e.idEvento,
      e.detectadoEm,
      e.tipo,
      e.servico,
      e.idVeiculo,
      e.stopId,
      e.descricao,
      e.evidencia,
      e.confianca.toFixed(2),
      e.modeloDetector,
    ]
      .map(escaparCsv)
      .join(","),
  );
  return [COLUNAS_EVENTOS.join(","), ...linhas].join("\n") + "\n";
}

/** "2026-01-03T13:37:10Z" (seconds precision). */
export const isoZ = (t: number) => new Date(Math.round(t / 1000) * 1000).toISOString().replace(".000Z", "Z");
/** "13:37:10Z" for evidence. */
export const horaZ = (t: number) => isoZ(t).slice(11);
/** "10:37" in Rio time, for descriptions. */
export const horaRio = (t: number) => isoZ(t + LIMIARES.fusoS * 1000).slice(11, 16);
/** Rounded minutes, "31 min". */
export const minutos = (s: number) => `${Math.round(s / 60)} min`;
