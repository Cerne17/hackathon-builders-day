import { tool } from "ai";
import { z } from "zod";
import { type TriagemDados, eventoSchema } from "./tipos";

/** Tools the triage agent may call. All read-only: the agent never writes. */
export function criarFerramentas(dados: TriagemDados) {
  return {
    buscarEvento: tool({
      description: "Busca um evento candidato pelo id, com descrição, evidência e confiança do detector.",
      inputSchema: z.object({ idEvento: z.string() }),
      execute: async ({ idEvento }) =>
        (await dados.buscarEvento(idEvento)) ?? { erro: `Evento ${idEvento} não encontrado` },
    }),
    eventosRecentesDaLinha: tool({
      description:
        "Lista eventos da mesma linha detectados antes de um instante. Use para ver se o problema se repete ou já foi avisado.",
      inputSchema: z.object({
        servico: z.string(),
        antesDe: z.string().describe("ISO 8601, UTC"),
        limite: z.number().int().min(1).max(20).default(10),
      }),
      execute: async ({ servico, antesDe, limite }) =>
        dados.eventosRecentesDaLinha(servico, antesDe, limite),
    }),
    relatosDePassageiros: tool({
      description:
        "Lista relatos de passageiros na mesma linha antes de um instante (tiroteio, fogo, atraso, não passou…), com a contagem por tipo. Relato também é candidato: vários do mesmo tipo reforçam a evidência.",
      inputSchema: z.object({
        servico: z.string(),
        antesDe: z.string().describe("ISO 8601, UTC"),
        limite: z.number().int().min(1).max(50).default(20),
      }),
      execute: async ({ servico, antesDe, limite }) => {
        const relatos = await dados.relatosDePassageiros(servico, antesDe, limite);
        const porTipo: Record<string, number> = {};
        for (const r of relatos) porTipo[r.tipo] = (porTipo[r.tipo] ?? 0) + 1;
        return { total: relatos.length, porTipo, relatos };
      },
    }),
    decisoesPassadas: tool({
      description:
        "Lista decisões anteriores do operador para o mesmo tipo de evento. Use para calibrar quando o operador costuma avisar o público.",
      inputSchema: z.object({
        tipo: eventoSchema.shape.tipo,
        limite: z.number().int().min(1).max(20).default(10),
      }),
      execute: async ({ tipo, limite }) => dados.decisoesPassadas(tipo, limite),
    }),
  };
}
