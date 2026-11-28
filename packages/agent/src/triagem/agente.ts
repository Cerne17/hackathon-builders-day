import { type LanguageModel, Output, ToolLoopAgent, isStepCount } from "ai";
import { MODELS, gatewayFallback } from "../models";
import { type PassoRastro, type Rastro, passosDoRastro } from "../rastro";
import { criarFerramentas } from "./ferramentas";
import { type Triagem, type TriagemDados, triagemSchema } from "./tipos";

export const INSTRUCOES_TRIAGEM = `Você é o agente de triagem do Centro de Operações de mobilidade do Rio.
Recebe o id de um evento candidato (atraso, viagem que não saiu, desvio, comboio, buraco de intervalo ou GPS mudo)
gerado por outro sistema. Evento não é fato: é candidato com evidência.

Passos:
1. Use buscarEvento para ler o evento e a evidência.
2. Use eventosRecentesDaLinha para ver se o problema se repete na linha.
3. Use decisoesPassadas para ver como o operador costuma decidir esse tipo.
4. Decida: "avisar" só se a espera do passageiro muda de forma relevante e a evidência é consistente.
   Na dúvida ou com evidência fraca (um veículo só, GPS ruidoso), "nao_avisar" com confiança baixa.
5. Se avisar, escreva textoSugerido curto em PT-BR (até 200 caracteres), com linha, sentido e ponto.

Nunca invente dados que as ferramentas não retornaram. A decisão final é sempre de um operador humano.`;

export type ResultadoTriagem = {
  runId: string;
  model: string;
  triagem: Triagem;
  passos: PassoRastro[];
};

/**
 * Runs the triage agent on one event and records the full trace.
 * The result is a recommendation: a human operator accepts, rejects or adjusts it.
 */
export async function triarEvento(opts: {
  idEvento: string;
  dados: TriagemDados;
  rastro: Rastro;
  /** Gateway model ID or a model instance (tests pass a mock). */
  model?: LanguageModel;
}): Promise<ResultadoTriagem> {
  const model = opts.model ?? MODELS.triagem;
  const modelId = typeof model === "string" ? model : `${model.provider}/${model.modelId}`;

  const agente = new ToolLoopAgent({
    model,
    instructions: INSTRUCOES_TRIAGEM,
    tools: criarFerramentas(opts.dados),
    output: Output.object({ schema: triagemSchema }),
    stopWhen: isStepCount(8),
    providerOptions: gatewayFallback(),
  });

  const runId = await opts.rastro.iniciar("triagem", modelId, { idEvento: opts.idEvento });
  try {
    const result = await agente.generate({ prompt: `Faça a triagem do evento ${opts.idEvento}.` });
    const passos = passosDoRastro(result.steps);
    const triagem = triagemSchema.parse(result.output);
    await opts.rastro.concluir(runId, {
      output: triagem,
      passos,
      inputTokens: result.totalUsage.inputTokens,
      outputTokens: result.totalUsage.outputTokens,
    });
    return { runId, model: modelId, triagem, passos };
  } catch (err) {
    await opts.rastro.falhar(runId, err instanceof Error ? err.message : String(err), []);
    throw err;
  }
}
