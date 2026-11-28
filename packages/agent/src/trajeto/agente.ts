import { type LanguageModel, Output, ToolLoopAgent, isStepCount } from "ai";
import type { AlertaApi, RotaApi } from "@repo/shared";
import { MODELS, gatewayFallback } from "../models";
import { type PassoRastro, type Rastro, passosDoRastro } from "../rastro";
import { type GrupoLugar, type Memoria, criarFerramentasTrajeto, hhmmParaInstante } from "./ferramentas";
import { type Conferencia, type RespostaTrajeto, type TrajetoDados, respostaTrajetoSchema } from "./tipos";

export const INSTRUCOES_TRAJETO = `Você é o assistente de trajeto de ônibus do Rio para passageiros.
Recebe um pedido em linguagem natural e a posição de origem do passageiro.

Passos:
1. Se o passageiro já escolheu o destino (stopId informado), use-o direto. Senão, descubra o
   destino com buscarLugar. Se mesmaRegiao = true, use o stopId em "usar" e siga.
   Se mesmaRegiao = false (lugares distantes com o mesmo nome), NÃO adivinhe: em
   precisaEsclarecer, pergunte qual deles, citando o nome de cada grupo.
   Se nada for encontrado: a busca é por nomes de pontos e lugares, não por endereço com
   número. Diga isso e peça um bairro, estação ou lugar conhecido perto do destino
   (ex.: "Copacabana", "Central do Brasil", "Maracanã"). Não peça para "ser mais geral".
2. Planeje com planejarRotas (de = origem do passageiro, para = stopId do destino).
3. Escolha a rota: a mais rápida, salvo se o passageiro pedir menos trocas ou se a mais rápida
   tiver alerta que a afete.
4. Se o passageiro deu um horário-limite, use conferirChegada antes de responder. Se não couber,
   diga isso com clareza e quanto falta.
5. Responda em PT-BR, curto, seguindo os passos da rota em ordem (baldeação é "depois", não "ou"):
   onde embarcar, linha(s), onde trocar, tempo total e alertas relevantes.

Use só o que as ferramentas retornaram. Nunca invente linha, ponto ou horário.`;

export type ResultadoTrajeto = {
  runId: string;
  model: string;
  resposta: RespostaTrajeto;
  /** The recommended route, taken from the tool result (never from model text). */
  rota: RotaApi | null;
  alertas: AlertaApi[];
  conferencia: Conferencia;
  /** Destination candidates to show as buttons when the agent asks which one. */
  opcoes: GrupoLugar[];
  passos: PassoRastro[];
};

/**
 * Passenger trip agent (#23): understands the request, finds the destination,
 * plans with transfers, checks the deadline, and answers. The answer is then
 * checked in code against the routes the tool actually returned.
 */
export async function planejarTrajeto(opts: {
  pergunta: string;
  /** "lat,lon" or a stop_id. */
  origem: string;
  /** Optional deadline from the UI, HH:MM local time. */
  chegarAte?: string;
  /** Destination stop already picked by the passenger (answer to a clarifying question). */
  destino?: string;
  dados: TrajetoDados;
  rastro: Rastro;
  model?: LanguageModel;
}): Promise<ResultadoTrajeto> {
  const model = opts.model ?? MODELS.trajeto;
  const modelId = typeof model === "string" ? model : `${model.provider}/${model.modelId}`;
  const memoria: Memoria = { ultimoPlano: null, destinoEscolhido: opts.destino };
  const agora = opts.dados.instante();
  const horaLocal = new Date(agora - 3 * 3_600_000).toISOString().slice(11, 16);

  const agente = new ToolLoopAgent({
    model,
    instructions: INSTRUCOES_TRAJETO,
    tools: criarFerramentasTrajeto(opts.dados, memoria),
    output: Output.object({ schema: respostaTrajetoSchema }),
    stopWhen: isStepCount(10),
    providerOptions: gatewayFallback(),
  });

  const runId = await opts.rastro.iniciar("trajeto", modelId, {
    pergunta: opts.pergunta,
    origem: opts.origem,
    chegarAte: opts.chegarAte ?? null,
    destino: opts.destino ?? null,
  });
  try {
    const result = await agente.generate({
      prompt:
        `Pedido do passageiro: ${opts.pergunta}\n` +
        `Origem do passageiro: ${opts.origem}\n` +
        `Agora são ${horaLocal} (hora do Rio).` +
        (opts.chegarAte ? `\nHorário-limite informado: ${opts.chegarAte}.` : "") +
        (opts.destino ? `\nDestino escolhido pelo passageiro: stopId ${opts.destino}.` : ""),
    });
    const passos = passosDoRastro(result.steps);
    const resposta = respostaTrajetoSchema.parse(result.output);

    // Deadline: the UI's, or the one the agent checked with conferirChegada.
    const conferida = [...passos].reverse().find((p) => p.kind === "tool_call" && p.toolName === "conferirChegada")?.payload as
      | { chegarAte?: string }
      | undefined;
    const conferencia = conferir(resposta, memoria, agora, opts.chegarAte ?? conferida?.chegarAte);
    const rota =
      resposta.escolha === "mais_rapida"
        ? (memoria.ultimoPlano?.maisRapida ?? null)
        : resposta.escolha === "menos_baldeacoes"
          ? (memoria.ultimoPlano?.menosBaldeacoes ?? null)
          : null;

    await opts.rastro.concluir(runId, {
      output: { resposta, conferencia },
      passos,
      inputTokens: result.totalUsage.inputTokens,
      outputTokens: result.totalUsage.outputTokens,
    });
    const opcoes = resposta.precisaEsclarecer ? (memoria.opcoes ?? []) : [];
    return { runId, model: modelId, resposta, rota, alertas: memoria.ultimoPlano?.alertas ?? [], conferencia, opcoes, passos };
  } catch (err) {
    await opts.rastro.falhar(runId, err instanceof Error ? err.message : String(err), []);
    throw err;
  }
}

/** Checks the model's answer against the last plan the tool returned. */
export function conferir(resposta: RespostaTrajeto, memoria: Memoria, agora: number, chegarAte?: string): Conferencia {
  const problemas: string[] = [];
  const rota =
    resposta.escolha === "mais_rapida"
      ? memoria.ultimoPlano?.maisRapida
      : resposta.escolha === "menos_baldeacoes"
        ? memoria.ultimoPlano?.menosBaldeacoes
        : undefined;
  if (resposta.escolha !== "nenhuma" && !rota) problemas.push("A rota escolhida não existe no planejamento retornado");
  if (resposta.escolha === "nenhuma" && !resposta.precisaEsclarecer && memoria.ultimoPlano?.maisRapida)
    problemas.push("Havia rota planejada, mas nenhuma foi recomendada");
  const chegada = rota ? agora + rota.totalS * 1000 : null;
  let cabeNoHorario: boolean | null = null;
  if (chegada !== null && chegarAte) {
    cabeNoHorario = chegada <= hhmmParaInstante(chegarAte, agora);
    if (!cabeNoHorario && !/n[aã]o (chega|d[aá]|cabe)|atras/i.test(resposta.resposta))
      problemas.push(`A rota chega depois de ${chegarAte}, e a resposta não avisa isso`);
  }
  return {
    rotaEncontrada: Boolean(rota),
    chegadaPrevista: chegada === null ? null : new Date(chegada).toISOString(),
    cabeNoHorario,
    problemas,
  };
}
