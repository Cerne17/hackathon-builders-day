import { z } from "zod";
import type { Evento } from "../triagem/tipos";

/** One row of `posicoes_replay`: a vehicle's last valid position known at a minute. */
export type PosicaoReplay = {
  /** Replay minute (ISO 8601, UTC). */
  instante: string;
  idVeiculo: string;
  servico: string | null;
  sentido: string | null;
  shapeId: string | null;
  latitude: number;
  longitude: number;
  /** km/h, null when the reading was discarded as noise. */
  velocidade: number | null;
  /** When the GPS reading itself was taken (ISO 8601, UTC). */
  registradoEm: string;
  /** Age of the reading at `instante`, in seconds. */
  idadeS: number;
};

/** Typical behaviour of a line (or one shape of it) over a past window. */
export type HistoricoTrecho = {
  /** Where the numbers come from. GTFS normals per stretch are not loaded yet (issue #9). */
  fonte: "posicoes_replay" | "posicoes_ao_vivo" | "gtfs";
  gtfsDisponivel: boolean;
  observacao: string | null;
  desde: string;
  ate: string;
  shapeId: string | null;
  amostras: number;
  medianaVelocidadeKmh: number | null;
  /** Share of readings with speed below 3 km/h. */
  fracaoParado: number | null;
  /** Median number of distinct vehicles of the line seen per minute. */
  veiculosPorMinutoMediana: number | null;
};

/** A previous event of the same line, with what the triage and the operator did about it. */
export type MemoriaLinha = {
  idEvento: string;
  detectadoEm: string;
  tipo: Evento["tipo"];
  idVeiculo: string | null;
  stopId: string | null;
  descricao: string;
  confianca: number;
  recomendacao: "avisar" | "nao_avisar" | null;
  confiancaTriagem: number | null;
  decisaoHumana: "aceitou" | "rejeitou" | "ajustou" | null;
};

/**
 * Read-only data the Monitor tools can query. Injected, so tests need no DB.
 * Every method takes an upper bound (`ate` / `antesDe`) and must not return
 * anything known after it: the tools pass the event's `detectadoEm`.
 */
export interface MonitorDados {
  buscarEvento(idEvento: string): Promise<Evento | null>;
  /** Replay rows of one vehicle with `desde <= instante <= ate`, oldest first. */
  posicoesDoVeiculo(idVeiculo: string, desde: string, ate: string): Promise<PosicaoReplay[]>;
  /** Replay rows of every vehicle of a line with `desde <= instante <= ate`, oldest first. */
  posicoesDaLinha(servico: string, desde: string, ate: string): Promise<PosicaoReplay[]>;
  /** Typical behaviour of the line (or shape) in `[desde, ate]`. */
  historicoDoTrecho(servico: string, shapeId: string | null, desde: string, ate: string): Promise<HistoricoTrecho>;
  /** Events of the line detected strictly before `antesDe`, newest first, with triage/decision outcome. */
  memoriaDaLinha(servico: string, antesDe: string, limite: number): Promise<MemoriaLinha[]>;
  /** GTFS polyline of a shape as [lon, lat] points, or null when the shape is unknown. */
  tracado(shapeId: string): Promise<[number, number][] | null>;
}

/** What the Monitor agent must return. Validated before it reaches the triage. */
export const parecerSchema = z.object({
  confirmado: z.boolean().describe("O problema descrito pelo evento se sustenta nos dados?"),
  confiancaAjustada: z
    .number()
    .min(0)
    .max(1)
    .describe("Confiança no evento depois da investigação, 0 a 1"),
  resumo: z.string().describe("Duas ou três frases em PT-BR para o agente de triagem"),
  achados: z
    .array(z.string())
    .min(1)
    .describe("Cada achado cita um dado retornado por uma ferramenta (ferramenta, valor, horário)"),
  causaProvavel: z
    .string()
    .nullable()
    .describe("Causa mais provável (ex.: GPS mudo, veículo retido, comboio), ou null se não há indício"),
});
export type Parecer = z.infer<typeof parecerSchema>;
