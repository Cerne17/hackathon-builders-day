import type { AlertaApi, ChegadaApi, RotaApi } from "@repo/shared";
import { z } from "zod";

export type PontoEncontrado = { stopId: string; nome: string; lat: number; lon: number };

export type RotasPlanejadas = { maisRapida: RotaApi | null; menosBaldeacoes: RotaApi | null; alertas: AlertaApi[] };

/** Read-only data the trip agent's tools can query. Injected, so tests need no DB. */
export interface TrajetoDados {
  /** Current instant (simulated clock in the POC), ms. */
  instante(): number;
  buscarLugar(texto: string): Promise<PontoEncontrado[]>;
  /** `de` / `para`: "lat,lon" or a stop_id. Null when a stop does not exist. */
  planejarRotas(q: { de: string; para: string; k?: number }): Promise<RotasPlanejadas | null>;
  proximosOnibus(stopId: string): Promise<{ ponto: PontoEncontrado; chegadas: ChegadaApi[] } | null>;
}

/** What the agent must return. Validated, then checked against the tool results. */
export const respostaTrajetoSchema = z.object({
  resposta: z.string().max(700).describe("Resposta ao passageiro, em PT-BR, curta e direta"),
  escolha: z
    .enum(["mais_rapida", "menos_baldeacoes", "nenhuma"])
    .describe("Qual rota de planejarRotas foi recomendada; 'nenhuma' se não deu para planejar"),
  destino: z
    .object({ stopId: z.string(), nome: z.string() })
    .nullable()
    .describe("Ponto de destino usado no planejamento"),
  precisaEsclarecer: z
    .string()
    .nullable()
    .describe("Pergunta ao passageiro quando o destino é ambíguo ou não foi encontrado; senão null"),
});
export type RespostaTrajeto = z.infer<typeof respostaTrajetoSchema>;

/** Deterministic check of the answer against what the tools actually returned. */
export type Conferencia = {
  rotaEncontrada: boolean;
  chegadaPrevista: string | null;
  /** Null when the passenger gave no deadline. */
  cabeNoHorario: boolean | null;
  problemas: string[];
};
