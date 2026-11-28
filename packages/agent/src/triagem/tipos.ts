import { z } from "zod";

/** An event candidate as the triage agent sees it (mirrors `eventos`). */
export const eventoSchema = z.object({
  idEvento: z.string(),
  detectadoEm: z.string().describe("ISO 8601, UTC"),
  tipo: z.enum(["atraso", "viagem_nao_saiu", "desvio", "comboio", "buraco", "gps_mudo"]),
  servico: z.string().describe("Linha, ex.: 371"),
  idVeiculo: z.string().nullable(),
  stopId: z.string().nullable(),
  descricao: z.string(),
  evidencia: z.string(),
  confianca: z.number().min(0).max(1),
  modeloDetector: z.string(),
});
export type Evento = z.infer<typeof eventoSchema>;

/** A past operator decision, used by the agent to calibrate. */
export const decisaoPassadaSchema = z.object({
  tipo: eventoSchema.shape.tipo,
  servico: z.string(),
  recomendacao: z.enum(["avisar", "nao_avisar"]),
  decisaoHumana: z.enum(["aceitou", "rejeitou", "ajustou"]),
  textoFinal: z.string().nullable(),
});
export type DecisaoPassada = z.infer<typeof decisaoPassadaSchema>;

/** What the triage agent must return. Validated before anything is stored. */
export const triagemSchema = z.object({
  recomendacao: z.enum(["avisar", "nao_avisar"]),
  confianca: z
    .number()
    .min(0)
    .max(1)
    .describe("Confiança da triagem, 0 a 1, não a do detector"),
  textoSugerido: z
    .string()
    .max(200)
    .nullable()
    .describe("Aviso ao passageiro, em PT-BR, só quando recomendacao = avisar"),
  justificativa: z.string().describe("Por que, citando a evidência consultada"),
});
export type Triagem = z.infer<typeof triagemSchema>;

/** A passenger report from the app (#73). A candidate, like events: never a fact on its own. */
export const relatoPassageiroSchema = z.object({
  tipo: z.string(),
  stopId: z.string().nullable(),
  instante: z.string(),
  texto: z.string().nullable(),
});
export type RelatoPassageiro = z.infer<typeof relatoPassageiroSchema>;

/** Read-only data the triage tools can query. Injected, so tests need no DB. */
export interface TriagemDados {
  /** Passenger reports on the line before an instant, newest first. No personal data. */
  relatosDePassageiros(servico: string, antesDe: string, limite: number): Promise<RelatoPassageiro[]>;
  buscarEvento(idEvento: string): Promise<Evento | null>;
  eventosRecentesDaLinha(servico: string, antesDe: string, limite: number): Promise<Evento[]>;
  decisoesPassadas(tipo: Evento["tipo"], limite: number): Promise<DecisaoPassada[]>;
}
