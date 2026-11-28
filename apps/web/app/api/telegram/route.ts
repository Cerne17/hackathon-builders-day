import { createDb } from "@repo/db";
import { consultarTrajeto } from "@/lib/assistente-trajeto";
import { buscarPontosPorNome } from "@/lib/consultas-passageiro";
import { receberTelegram } from "@/lib/telegram";

export const maxDuration = 60;

export function POST(req: Request) {
  return receberTelegram(req, process.env.TELEGRAM_WEBHOOK_SECRET, {
    consultarTrajeto,
    async buscarOrigem(nome) {
      const [ponto] = await buscarPontosPorNome(createDb(), nome, 1);
      return ponto && { id: ponto.stopId, nome: ponto.nome };
    },
  });
}
