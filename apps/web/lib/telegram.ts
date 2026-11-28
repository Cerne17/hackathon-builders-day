import { timingSafeEqual } from "node:crypto";
import { lugar } from "@repo/shared";
import { z } from "zod";
import type { consultarTrajeto } from "./assistente-trajeto";

const CENTRAL = { id: "-22.9035,-43.1909", nome: "Central do Brasil (origem padrão)" };
const APP = "https://1565.cerne.pro/passageiro";
const AJUDA =
  "Oi! Eu sou o Rato de Ônibus. Me diga para onde você vai e eu monto a rota com os ônibus de agora.\n\n" +
  "Toque num exemplo abaixo ou escreva do seu jeito:\n" +
  "• “Quero ir ao Maracanã” (saio da Central do Brasil)\n" +
  "• “Da Praça Tiradentes para o Maracanã” (outra partida)\n" +
  "• acrescente “até 11:30” se tiver hora marcada.";
const horaRio = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

/** Telegram limits callback_data to 64 bytes. */
const MAX_CALLBACK = 64;

const chat = z.object({ id: z.number().int(), type: z.string() });
const atualizacao = z.object({
  message: z.object({ chat, text: z.string().optional() }).optional(),
  /** A tap on an inline button (destination choice). */
  callback_query: z
    .object({ id: z.string(), data: z.string().optional(), message: z.object({ chat }).optional() })
    .optional(),
});

type Botao = { text: string; callback_data?: string; url?: string };
/** reply_markup of the Bot API: inline buttons under the message, or a quick-reply keyboard. */
type Teclado =
  | { inline_keyboard: Botao[][] }
  | { keyboard: { text: string }[][]; resize_keyboard: true; one_time_keyboard?: boolean; input_field_placeholder?: string };
type Resposta = { texto: string; teclado?: Teclado };

type Dependencias = {
  consultarTrajeto: typeof consultarTrajeto;
  buscarOrigem: (nome: string) => Promise<{ id: string; nome: string } | undefined>;
  /** Stops the loading spinner on a tapped button (answerCallbackQuery). Optional: needs the bot token. */
  confirmarBotao?: (callbackId: string) => Promise<void>;
};

/** Quick replies shown with the help text: one tap sends a real request. */
const EXEMPLOS: Teclado = {
  keyboard: [
    [{ text: "Quero ir ao Maracanã" }, { text: "Quero ir a Copacabana" }],
    [{ text: "Da Praça Tiradentes para o Maracanã até 11:30" }],
  ],
  resize_keyboard: true,
  input_field_placeholder: "Para onde você vai?",
};

/** Encodes a destination choice in a button; null when it would not fit Telegram's 64 bytes. */
export function dadosDoBotao(destino: string, origem: string, chegarAte?: string) {
  const dados = `p|${destino}|${origem}|${chegarAte ?? ""}`;
  return Buffer.byteLength(dados) <= MAX_CALLBACK ? dados : null;
}

/** A tapped button back into the equivalent `/ponto` command, so both paths share one flow. */
function comandoDoBotao(dados: string | undefined) {
  const m = dados?.match(/^p\|([\w.-]+)\|([^|]+)\|((?:\d{1,2}:\d{2})?)$/);
  return m ? `/ponto ${m[1]} ${m[2]}${m[3] ? ` ${m[3]}` : ""}` : null;
}

export async function receberTelegram(req: Request, segredo: string | undefined, deps: Dependencias) {
  if (!segredo) return new Response(null, { status: 503 });
  const recebido = Buffer.from(req.headers.get("x-telegram-bot-api-secret-token") ?? "");
  const esperado = Buffer.from(segredo);
  if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) {
    return new Response(null, { status: 401 });
  }

  const update = atualizacao.safeParse(await req.json().catch(() => null));
  if (!update.success) return new Response(null, { status: 400 });

  const toque = update.data.callback_query;
  const conversa = toque?.message?.chat ?? update.data.message?.chat;
  if (conversa?.type !== "private") return new Response(null, { status: 204 });
  if (toque) await deps.confirmarBotao?.(toque.id).catch(() => {});
  const texto = toque ? comandoDoBotao(toque.data) : (update.data.message?.text?.trim() ?? "");
  if (texto === null) return new Response(null, { status: 204 });

  let resposta: Resposta;
  try {
    resposta = await responderTelegram(texto, deps);
  } catch {
    resposta = {
      texto: "Não consegui consultar o trajeto agora. Tente de novo em instantes ou abra o app.",
      teclado: { inline_keyboard: [[{ text: "Abrir o app", url: APP }]] },
    };
  }
  return Response.json({
    method: "sendMessage",
    chat_id: conversa.id,
    text: resposta.texto,
    ...(resposta.teclado ? { reply_markup: resposta.teclado } : {}),
  });
}

async function responderTelegram(texto: string, deps: Dependencias): Promise<Resposta> {
  if (texto.length < 3 || texto.length > 300 || /^\/(start|help)(?:\s|@|$)/i.test(texto)) return { texto: AJUDA, teclado: EXEMPLOS };

  const selecao = texto.match(/^\/ponto\s+([\w.-]+)\s+(\S+)(?:\s+(\d{1,2}:\d{2}))?$/i);
  const origemInformada = !selecao && texto.match(/^(?:de|da|do)\s+(.+?)\s+para\s+(.+)$/i);
  const ponto = origemInformada ? await deps.buscarOrigem(origemInformada[1]) : CENTRAL;
  if (!ponto) {
    return {
      texto: `Não encontrei a partida “${origemInformada ? origemInformada[1] : ""}”. Escreva o nome de uma estação ou ponto, depois “para” e o destino.`,
      teclado: EXEMPLOS,
    };
  }
  const origem = selecao?.[2] ?? ponto.id;
  if (!lugar.safeParse(origem).success || (texto.startsWith("/") && !selecao)) return { texto: AJUDA, teclado: EXEMPLOS };

  const pergunta = selecao ? "Planeje a rota para o ponto escolhido." : origemInformada ? origemInformada[2] : texto;
  const chegarAte = selecao?.[3] ?? pergunta.match(/\baté\s+((?:[01]?\d|2[0-3]):[0-5]\d)\b/i)?.[1];
  const { instante, resultado } = await deps.consultarTrajeto({ pergunta, origem, chegarAte, destino: selecao?.[1] });

  if (!resultado.rota) {
    const opcoes = resultado.opcoes.slice(0, 6);
    if (!opcoes.length) {
      return {
        texto: "Não encontrei uma rota para esse pedido. Tente o nome de uma estação, um bairro ou um ponto conhecido perto do destino.",
        teclado: EXEMPLOS,
      };
    }
    const botoes = opcoes.map(({ nome, usar }) => ({ nome: nome.slice(0, 60), dados: dadosDoBotao(usar, origem, chegarAte) }));
    // Buttons when every choice fits; the old copy-paste command only as a fallback.
    if (botoes.every((b) => b.dados)) {
      return {
        texto: "Encontrei mais de um lugar com esse nome. Qual deles? Toque no destino:",
        teclado: { inline_keyboard: botoes.map((b) => [{ text: b.nome, callback_data: b.dados! }]) },
      };
    }
    const comandos = opcoes.map(({ nome, usar }) => `${nome.slice(0, 100)}\n/ponto ${usar} ${origem}${chegarAte ? ` ${chegarAte}` : ""}`);
    return { texto: ["Qual destino você quis dizer? Toque no comando do ponto escolhido.", ...comandos].join("\n\n") };
  }

  const { rota, resposta, alertas, conferencia } = resultado;
  const minutos = (segundos: number) => Math.ceil(segundos / 60);
  const etapas = rota.pernas.map((perna, i) => {
    if (perna.tipo === "pe") return `${i + 1}. Caminhe até ${perna.para.nome} (${minutos(perna.duracaoS)} min).`;
    const embarque = perna.paradas[0]?.nome ?? "o ponto indicado";
    const desembarque = perna.paradas.at(-1)?.nome ?? "a última parada do trecho";
    return `${i + 1}. Pegue o ônibus ${perna.linha} em ${embarque}, com espera estimada de ${minutos(perna.esperaS)} min. Desça em ${desembarque}.`;
  });
  const sugestao = rota.pernas.some((perna) => perna.tipo === "onibus" && perna.fonteEspera === "intervalo")
    ? "Reserve alguns minutos a mais. Em pelo menos um trecho, a espera é estimada pelo intervalo da linha."
    : "Abra o app para acompanhar o ônibus no mapa e ver outras rotas.";
  const chegada = conferencia.chegadaPrevista ? ` Chegada prevista às ${horaRio.format(new Date(conferencia.chegadaPrevista))}.` : "";
  const prazo = conferencia.cabeNoHorario === false ? ` A rota chega depois de ${chegarAte ?? "seu horário-limite"}.` : "";
  const avisos = alertas.slice(0, 3).map(({ servico, texto }) => `• ${servico} — ${texto.slice(0, 220)}`);
  return {
    texto: [
      `Rota recomendada${resposta.destino ? ` até ${resposta.destino.nome}` : ""}`,
      ...(selecao ? [] : [`Saída de ${ponto.nome}`]),
      `${minutos(rota.totalS)} min estimados.${chegada}${prazo} Consulta no relógio da demo às ${horaRio.format(new Date(instante))}.`,
      "",
      ...etapas,
      "",
      ...(avisos.length ? ["Avisos", ...avisos] : ["Sem avisos para o trajeto."]),
      "",
      sugestao,
    ].join("\n"),
    teclado: { inline_keyboard: [[{ text: "Abrir no app", url: APP }]] },
  };
}
