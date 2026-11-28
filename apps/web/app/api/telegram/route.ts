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
    // Stops the spinner on a tapped destination button. Without the token the
    // answer still arrives; the button just keeps loading for a few seconds.
    async confirmarBotao(callbackId) {
      const token = process.env.TELEGRAM_BOT_TOKEN;
      if (!token) return;
      await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ callback_query_id: callbackId }),
        signal: AbortSignal.timeout(5_000),
      });
    },
  });
}
