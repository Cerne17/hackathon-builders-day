import { createDb, eq, relatos, telegramConversas } from "@repo/db";
import { consultarTrajeto } from "@/lib/assistente-trajeto";
import { buscarPontosPorNome } from "@/lib/consultas-passageiro";
import { contextoDaConsulta } from "@/lib/relogio";
import { type Conversas, receberTelegram } from "@/lib/telegram";

export const maxDuration = 60;

/** Telegram chat state in Neon, so the next message completes the request with or without "Reply". */
function conversasNoBanco(): Conversas {
  const db = createDb();
  return {
    async ler(chatId) {
      const [r] = await db.select().from(telegramConversas).where(eq(telegramConversas.chatId, chatId)).limit(1);
      return r
        ? { partida: r.partida, nomePartida: r.nomePartida, destino: r.destino, relatoLinha: r.relatoLinha, atualizadoEm: r.atualizadoEm.getTime() }
        : null;
    },
    async gravar(chatId, estado) {
      if (!estado) {
        await db.delete(telegramConversas).where(eq(telegramConversas.chatId, chatId));
        return;
      }
      const valores = { ...estado, atualizadoEm: new Date() };
      await db
        .insert(telegramConversas)
        .values({ chatId, ...valores })
        .onConflictDoUpdate({ target: telegramConversas.chatId, set: valores });
    },
  };
}

export function POST(req: Request) {
  return receberTelegram(req, process.env.TELEGRAM_WEBHOOK_SECRET, {
    conversas: conversasNoBanco(),
    // Same table as the app's "Reportar problema": the operator sees it in the queue page.
    async registrarRelato({ tipo, servico, texto }) {
      const db = createDb();
      const { instante } = await contextoDaConsulta(db);
      await db.insert(relatos).values({ tipo, servico: servico ?? null, texto: texto ?? null, instante: new Date(instante) });
    },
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
