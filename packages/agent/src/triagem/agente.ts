import { type LanguageModel, Output, ToolLoopAgent, isStepCount } from "ai";
import { MODELS, gatewayFallback } from "../models";
import { type PassoRastro, type Rastro, passosDoRastro } from "../rastro";
import { criarFerramentas } from "./ferramentas";
import { type OrigemTexto, garantirTexto } from "./texto";
import { type Triagem, type TriagemDados, triagemSchema } from "./tipos";

export const INSTRUCOES_TRIAGEM = `Você é o agente de triagem do Centro de Operações de mobilidade do Rio.
Recebe o id de um evento candidato (atraso, viagem que não saiu, desvio, comboio, buraco de intervalo ou GPS mudo)
gerado por outro sistema. Evento não é fato: é candidato com evidência.

Passos:
1. Use buscarEvento para ler o evento e a evidência.
2. Use eventosRecentesDaLinha para ver se o problema se repete na linha.
3. Use decisoesPassadas para ver como o operador costuma decidir esse tipo.
4. Use relatosDePassageiros para ver se passageiros relataram problema na mesma linha antes do evento.
   Relato também é candidato: vários do mesmo tipo reforçam a evidência; nenhum relato não prova nada.
   Relato de tiroteio, fogo ou assédio é risco à segurança: cite-o na justificativa.
5. Decida: "avisar" só se a espera do passageiro muda de forma relevante e a evidência é consistente.
   Na dúvida ou com evidência fraca (um veículo só, GPS ruidoso), "nao_avisar" com confiança baixa.
6. Se a mensagem trouxer o parecer do Agente Monitor da Linha, use-o como evidência adicional,
   mas confira com as ferramentas e diga na justificativa se concorda ou discorda dele.
7. Se avisar, escreva textoSugerido curto em PT-BR (até 200 caracteres), com linha, sentido e ponto.

Nunca invente dados que as ferramentas não retornaram. A decisão final é sempre de um operador humano.`;

export type ResultadoTriagem = {
  /** "complemento"/"padrao" when the agent recommended avisar without a text. */
  origemTexto: OrigemTexto;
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
  /** Extra context appended to the prompt, e.g. the Line Monitor's parecer. */
  contexto?: string;
}): Promise<ResultadoTriagem> {
  const model = opts.model ?? MODELS.triagem;
  const modelId = typeof model === "string" ? model : `${model.provider}/${model.modelId}`;

  const agente = new ToolLoopAgent({
    model,
    instructions: INSTRUCOES_TRIAGEM,
    tools: criarFerramentas(opts.dados),
    output: Output.object({ schema: triagemSchema }),
    stopWhen: isStepCount(8),
    // The first step must call a tool: the triage reads the event itself and
    // does not just echo the Monitor's parecer.
    prepareStep: ({ stepNumber }) => (stepNumber === 0 ? { toolChoice: "required" } : {}),
    providerOptions: gatewayFallback(),
  });

  const input = opts.contexto ? { idEvento: opts.idEvento, contexto: opts.contexto } : { idEvento: opts.idEvento };
  const runId = await opts.rastro.iniciar("triagem", modelId, input);
  try {
    const pedido = `Faça a triagem do evento ${opts.idEvento}.`;
    const result = await agente.generate({ prompt: opts.contexto ? `${pedido}\n\n${opts.contexto}` : pedido });
    const passos = passosDoRastro(result.steps);
    if (!passos.some((p) => p.kind === "tool_call")) {
      throw new Error("Triagem sem consulta: o modelo não chamou nenhuma ferramenta");
    }
    const { triagem, origemTexto } = await garantirTexto(triagemSchema.parse(result.output), {
      model,
      buscarEvento: () => opts.dados.buscarEvento(opts.idEvento),
    });
    await opts.rastro.concluir(runId, {
      output: origemTexto === "triagem" ? triagem : { ...triagem, origemTexto },
      passos,
      inputTokens: result.totalUsage.inputTokens,
      outputTokens: result.totalUsage.outputTokens,
    });
    return { runId, model: modelId, triagem, passos, origemTexto };
  } catch (err) {
    await opts.rastro.falhar(runId, err instanceof Error ? err.message : String(err), []);
    throw err;
  }
}
