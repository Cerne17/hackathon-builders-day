import { createDb, eq, relatos, telegramConversas } from "@repo/db";
import { after } from "next/server";
import { consultarTrajeto } from "@/lib/assistente-trajeto";
import { buscarPontosPorNome } from "@/lib/consultas-passageiro";
import { desenharMapaRota } from "@/lib/mapa-rota-imagem";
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

/** Bot API call with the bot token; null without it (then the webhook answers synchronously). */
function api() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  return (metodo: string, corpo: Record<string, unknown>) =>
    fetch(`https://api.telegram.org/bot${token}/${metodo}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(10_000),
    });
}

export function POST(req: Request) {
  const bot = api();
  return receberTelegram(req, process.env.TELEGRAM_WEBHOOK_SECRET, {
    ...(bot && {
      // Reply at once ("typing…") and send the route from after(): a 20 s agent call
      // inside the webhook made Telegram resend the update and the route came 2–3 times.
      emSegundoPlano: (tarefa: () => Promise<void>) => after(tarefa),
      async enviarMensagem(corpo: Record<string, unknown>) {
        const { method, ...resto } = corpo;
        await bot(String(method), resto);
      },
      // Route map as a photo after the steps (multipart upload of the PNG).
      mapa: {
        desenhar: desenharMapaRota,
        async enviarFoto(chatId: number, png: Uint8Array, legenda: string) {
          const corpo = new FormData();
          corpo.set("chat_id", String(chatId));
          corpo.set("caption", legenda);
          corpo.set("photo", new Blob([png as Uint8Array<ArrayBuffer>], { type: "image/png" }), "rota.png");
          const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendPhoto`, {
            method: "POST",
            body: corpo,
            signal: AbortSignal.timeout(15_000),
          });
          if (!r.ok) throw new Error(`Telegram sendPhoto: ${r.status}`);
        },
      },
    }),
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
