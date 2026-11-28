import { timingSafeEqual } from "node:crypto";
import { lugar } from "@repo/shared";
import { z } from "zod";
import type { consultarTrajeto } from "./assistente-trajeto";

const CENTRAL = { id: "-22.9035,-43.1909", nome: "Central do Brasil (origem padrão)" };
const APP = "https://1565.cerne.pro/passageiro";
const AJUDA =
  "Envie um pedido como “Quero ir ao Maracanã”. Uso a Central do Brasil como partida padrão. " +
  "Para sair de outro ponto, escreva “Da Praça Tiradentes para o Maracanã”. " +
  "Se tiver hora marcada, acrescente o horário, como “até 11:30”.";
const horaRio = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

const atualizacao = z.object({
  message: z.object({
    chat: z.object({ id: z.number().int(), type: z.string() }),
    text: z.string().optional(),
  }).optional(),
});

type Dependencias = {
  consultarTrajeto: typeof consultarTrajeto;
  buscarOrigem: (nome: string) => Promise<{ id: string; nome: string } | undefined>;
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
  const mensagem = update.data.message;
  if (mensagem?.chat.type !== "private") return new Response(null, { status: 204 });

  let texto: string;
  try {
    texto = await responderTelegram(mensagem.text?.trim() ?? "", deps);
  } catch {
    texto = "Não consegui consultar o trajeto agora. Tente novamente ou abra o app em " + APP;
  }
  return Response.json({ method: "sendMessage", chat_id: mensagem.chat.id, text: texto });
}

async function responderTelegram(texto: string, deps: Dependencias): Promise<string> {
  if (texto.length < 3 || texto.length > 300 || /^\/(start|help)(?:\s|@|$)/i.test(texto)) return AJUDA;

  const selecao = texto.match(/^\/ponto\s+([\w.-]+)\s+(\S+)(?:\s+(\d{1,2}:\d{2}))?$/i);
  const origemInformada = !selecao && texto.match(/^(?:de|da|do)\s+(.+?)\s+para\s+(.+)$/i);
  const ponto = origemInformada ? await deps.buscarOrigem(origemInformada[1]) : CENTRAL;
  if (!ponto) return "Não encontrei a origem. Envie o nome de uma estação ou ponto próximo e depois “para” e o destino.";
  const origem = selecao?.[2] ?? ponto.id;
  if (!lugar.safeParse(origem).success || (texto.startsWith("/") && !selecao)) return AJUDA;

  const pergunta = selecao ? "Planeje a rota para o ponto escolhido." : origemInformada ? origemInformada[2] : texto;
  const chegarAte = selecao?.[3] ?? pergunta.match(/\baté\s+((?:[01]?\d|2[0-3]):[0-5]\d)\b/i)?.[1];
  const { instante, resultado } = await deps.consultarTrajeto({ pergunta, origem, chegarAte, destino: selecao?.[1] });

  if (!resultado.rota) {
    const opcoes = resultado.opcoes.slice(0, 5).map(({ nome, usar }) =>
      `${nome.slice(0, 100)}\n/ponto ${usar} ${origem}${chegarAte ? ` ${chegarAte}` : ""}`,
    );
    if (opcoes.length) return ["Qual destino você quis dizer? Copie e envie o comando do ponto escolhido.", ...opcoes].join("\n\n");
    return "Não encontrei uma rota para esse pedido. Tente informar uma estação, um bairro ou um ponto conhecido perto do destino.";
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
    : "Abra o mapa do app para acompanhar os pontos e consultar outras rotas.";
  const chegada = conferencia.chegadaPrevista ? ` Chegada prevista às ${horaRio.format(new Date(conferencia.chegadaPrevista))}.` : "";
  const prazo = conferencia.cabeNoHorario === false ? ` A rota chega depois de ${chegarAte ?? "seu horário-limite"}.` : "";
  const avisos = alertas.slice(0, 3).map(({ servico, texto }) => `• ${servico} — ${texto.slice(0, 220)}`);
  return [
    `Rota recomendada${resposta.destino ? ` até ${resposta.destino.nome}` : ""}`,
    ...(selecao ? [] : [`Saída de ${ponto.nome}`]),
    `${minutos(rota.totalS)} min estimados.${chegada}${prazo} Consulta no relógio da demo às ${horaRio.format(new Date(instante))}.`,
    "",
    ...etapas,
    "",
    ...(avisos.length ? ["Avisos", ...avisos] : ["Sem avisos para o trajeto."]),
    "",
    sugestao,
    APP,
  ].join("\n");
}
