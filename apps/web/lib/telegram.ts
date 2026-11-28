import { timingSafeEqual } from "node:crypto";
import { lugar } from "@repo/shared";
import { z } from "zod";
import type { consultarTrajeto } from "./assistente-trajeto";

const APP = "https://1565.cerne.pro/passageiro";
const AJUDA =
  "Oi! Eu sou o Rato de Ônibus. Eu monto a sua rota com os ônibus de agora.\n\n" +
  "De onde você vai sair? Toque em “Enviar minha localização” ou escreva o ponto de partida e o destino, " +
  "como “Da Praça Tiradentes para o Maracanã”. Se tiver hora marcada, acrescente “até 11:30”.";
const horaRio = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

/** Telegram limits callback_data to 64 bytes. */
const MAX_CALLBACK = 64;

/**
 * The bot keeps no conversation state on the server. When it asks a follow-up
 * question it writes what it already knows in the question itself, and the
 * answer comes back as a reply to that message (`reply_to_message`).
 */
const MARCA_DESTINO = "Destino: ";
const MARCA_PARTIDA = "Partida: sua localização ";

const chat = z.object({ id: z.number().int(), type: z.string() });
const mensagem = z.object({
  chat,
  text: z.string().optional(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).optional(),
  reply_to_message: z.object({ text: z.string().optional() }).optional(),
});
const atualizacao = z.object({
  message: mensagem.optional(),
  /** A tap on an inline button (destination choice). */
  callback_query: z
    .object({ id: z.string(), data: z.string().optional(), message: z.object({ chat }).optional() })
    .optional(),
});

type Botao = { text: string; callback_data?: string; url?: string };
/** reply_markup of the Bot API. */
type Teclado =
  | { inline_keyboard: Botao[][] }
  | {
      keyboard: { text: string; request_location?: boolean }[][];
      resize_keyboard: true;
      one_time_keyboard?: boolean;
      input_field_placeholder?: string;
    }
  | { force_reply: true; input_field_placeholder?: string };
type Resposta = { texto: string; teclado?: Teclado };

type Dependencias = {
  consultarTrajeto: typeof consultarTrajeto;
  buscarOrigem: (nome: string) => Promise<{ id: string; nome: string } | undefined>;
  /** Stops the loading spinner on a tapped button (answerCallbackQuery). Optional: needs the bot token. */
  confirmarBotao?: (callbackId: string) => Promise<void>;
  /** Short-lived state per chat (telegram_conversas). Optional: without it only "Reply" answers are understood. */
  conversas?: Conversas;
};

/** What the bot already knows in a chat: where the person leaves from, or where they go. */
export type EstadoConversa = { partida: string | null; nomePartida: string | null; destino: string | null; atualizadoEm: number };
export type Conversas = {
  ler(chatId: string): Promise<EstadoConversa | null>;
  gravar(chatId: string, estado: Omit<EstadoConversa, "atualizadoEm"> | null): Promise<void>;
};
/** After this the conversation starts over: a location from an hour ago is not where the person is. */
export const CONVERSA_VALIDA_MS = 30 * 60_000;

/** Start keyboard: share the location in one tap, or a full example. */
const INICIO: Teclado = {
  keyboard: [[{ text: "Enviar minha localização", request_location: true }], [{ text: "Da Praça Tiradentes para o Maracanã" }]],
  resize_keyboard: true,
  one_time_keyboard: true,
  input_field_placeholder: "De onde você vai sair?",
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

type Entrada = {
  texto: string;
  localizacao?: { lat: number; lon: number };
  /** Text of the bot message the person replied to, if any. */
  respondendoA?: string;
};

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
  const msg = update.data.message;
  const conversa = toque?.message?.chat ?? msg?.chat;
  if (conversa?.type !== "private") return new Response(null, { status: 204 });
  if (toque) await deps.confirmarBotao?.(toque.id).catch(() => {});

  let entrada: Entrada;
  if (toque) {
    const comando = comandoDoBotao(toque.data);
    if (comando === null) return new Response(null, { status: 204 });
    entrada = { texto: comando };
  } else {
    entrada = {
      texto: msg?.text?.trim() ?? "",
      localizacao: msg?.location && { lat: msg.location.latitude, lon: msg.location.longitude },
      respondendoA: msg?.reply_to_message?.text,
    };
  }

  let resposta: Resposta;
  try {
    resposta = await responderTelegram(String(conversa.id), entrada, deps);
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

const coordenada = (p: { lat: number; lon: number }) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
const destinoDaPergunta = (t?: string) => t?.split("\n").find((l) => l.startsWith(MARCA_DESTINO))?.slice(MARCA_DESTINO.length).trim();
const partidaDaPergunta = (t?: string) =>
  t?.split("\n").find((l) => l.startsWith(MARCA_PARTIDA))?.match(/\((-?\d+\.\d+),\s*(-?\d+\.\d+)\)/)?.slice(1, 3).join(",");

async function responderTelegram(
  chatId: string,
  { texto, localizacao, respondendoA }: Entrada,
  deps: Dependencias,
): Promise<Resposta> {
  const salvo = await deps.conversas?.ler(chatId).catch(() => null);
  const estado = salvo && Date.now() - salvo.atualizadoEm < CONVERSA_VALIDA_MS ? salvo : null;
  const gravar = (e: Omit<EstadoConversa, "atualizadoEm"> | null) => deps.conversas?.gravar(chatId, e).catch(() => {});
  // A "Reply" to the bot's question wins; otherwise what the chat already told us.
  const destinoPendente = destinoDaPergunta(respondendoA) ?? (respondendoA ? undefined : (estado?.destino ?? undefined));
  const partidaPendente = partidaDaPergunta(respondendoA) ?? (respondendoA ? undefined : (estado?.partida ?? undefined));
  const nomePartidaPendente = partidaDaPergunta(respondendoA) ? "sua localização" : (estado?.nomePartida ?? "sua partida");

  // Location shared: it is the starting point.
  if (localizacao) {
    const origem = coordenada(localizacao);
    if (destinoPendente) {
      await gravar({ partida: origem, nomePartida: "sua localização", destino: null });
      return planejar(deps, { pergunta: destinoPendente, origem, nomeOrigem: "sua localização" });
    }
    await gravar({ partida: origem, nomePartida: "sua localização", destino: null });
    return {
      texto: `Recebi sua localização.\n${MARCA_PARTIDA}(${origem.replace(",", ", ")})\nPara onde você vai?`,
      teclado: { force_reply: true, input_field_placeholder: "Ex.: Maracanã até 11:30" },
    };
  }

  if (/^\/(start|help)(?:\s|@|$)/i.test(texto) || texto.length < 3 || texto.length > 300) {
    await gravar(null);
    return { texto: AJUDA, teclado: INICIO };
  }

  const selecao = texto.match(/^\/ponto\s+([\w.-]+)\s+(\S+)(?:\s+(\d{1,2}:\d{2}))?$/i);
  if (selecao) {
    if (!lugar.safeParse(selecao[2]).success) return { texto: AJUDA, teclado: INICIO };
    return planejar(deps, { pergunta: "Planeje a rota para o ponto escolhido.", origem: selecao[2], destino: selecao[1], chegarAte: selecao[3] });
  }
  if (texto.startsWith("/")) return { texto: AJUDA, teclado: INICIO };

  // "Da Praça Tiradentes para o Maracanã": both in one message, whatever was pending.
  const completo = texto.match(/^(?:de|da|do)\s+(.+?)\s+para\s+(.+)$/i);
  if (completo) {
    const ponto = await deps.buscarOrigem(completo[1]);
    if (!ponto) {
      await gravar({ partida: null, nomePartida: null, destino: completo[2] });
      return perguntarOrigem(completo[2], `Não encontrei a partida “${completo[1]}”. `);
    }
    await gravar({ partida: ponto.id, nomePartida: ponto.nome, destino: null });
    return planejar(deps, { pergunta: completo[2], origem: ponto.id, nomeOrigem: ponto.nome });
  }

  // We know where the person leaves from: this text is the destination.
  if (partidaPendente) return planejar(deps, { pergunta: texto, origem: partidaPendente, nomeOrigem: nomePartidaPendente });

  // We know where they go: this text is the starting point.
  if (destinoPendente) {
    const ponto = await deps.buscarOrigem(texto);
    if (!ponto) return perguntarOrigem(destinoPendente, `Não encontrei “${texto}”. `);
    await gravar({ partida: ponto.id, nomePartida: ponto.nome, destino: null });
    return planejar(deps, { pergunta: destinoPendente, origem: ponto.id, nomeOrigem: ponto.nome });
  }

  // Only a destination: ask where the person leaves from instead of assuming.
  const destino = texto.replace(/^(quero\s+)?(ir|chegar)\s+(a|ao|à|para|pra|no|na)\s+/i, "").trim() || texto;
  await gravar({ partida: null, nomePartida: null, destino });
  return perguntarOrigem(destino);
}

function perguntarOrigem(destino: string, prefixo = ""): Resposta {
  return {
    texto: `${prefixo}${MARCA_DESTINO}${destino}\nDe onde você vai sair? Envie sua localização ou escreva o ponto, a estação ou o bairro de partida.`,
    teclado: {
      keyboard: [[{ text: "Enviar minha localização", request_location: true }]],
      resize_keyboard: true,
      one_time_keyboard: true,
      input_field_placeholder: "Ex.: Central do Brasil",
    },
  };
}

async function planejar(
  deps: Dependencias,
  { pergunta, origem, nomeOrigem, destino, chegarAte: prazo }: { pergunta: string; origem: string; nomeOrigem?: string; destino?: string; chegarAte?: string },
): Promise<Resposta> {
  const chegarAte = prazo ?? pergunta.match(/\baté\s+((?:[01]?\d|2[0-3]):[0-5]\d)\b/i)?.[1];
  const { instante, resultado } = await deps.consultarTrajeto({ pergunta, origem, chegarAte, destino });

  if (!resultado.rota) {
    const opcoes = resultado.opcoes.slice(0, 6);
    if (!opcoes.length) {
      return {
        texto: "Não encontrei uma rota para esse pedido. Tente o nome de uma estação, um bairro ou um ponto conhecido perto do destino.",
        teclado: INICIO,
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
  const atraso = conferencia.cabeNoHorario === false ? ` A rota chega depois de ${chegarAte ?? "seu horário-limite"}.` : "";
  const avisos = alertas.slice(0, 3).map(({ servico, texto }) => `• ${servico} — ${texto.slice(0, 220)}`);
  return {
    texto: [
      `Rota recomendada${resposta.destino ? ` até ${resposta.destino.nome}` : ""}`,
      ...(nomeOrigem ? [`Saída de ${nomeOrigem}`] : []),
      `${minutos(rota.totalS)} min estimados.${chegada}${atraso} Consulta no relógio da demo às ${horaRio.format(new Date(instante))}.`,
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
