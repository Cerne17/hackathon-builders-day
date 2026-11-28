import { type LanguageModel, NoObjectGeneratedError, Output, ToolLoopAgent, isStepCount } from "ai";
import { z } from "zod";
import { MODELS, gatewayFallback } from "../models";
import { type PassoRastro, type Rastro, passosDoRastro } from "../rastro";
import { criarFerramentasMonitor } from "./ferramentas";
import { type MonitorDados, type Parecer, parecerSchema } from "./tipos";

export const INSTRUCOES_MONITOR = `Você é o Agente Monitor da Linha do Centro de Operações de mobilidade do Rio.
O detector por regras acordou você com um evento candidato numa linha (atraso, viagem que não saiu,
desvio, comboio, buraco de intervalo ou GPS mudo). Seu trabalho é investigar se o evento se sustenta
antes de ele ir para a triagem. Você não decide se avisa o passageiro.

Ferramentas (todas só leem dados conhecidos até o instante do evento):
- trajetoDoVeiculo: posições recentes do veículo do evento (parado? andando? fora do sentido?).
- distanciaAoTracado: distância de cada leitura até o traçado GTFS. O shape_id sozinho não prova que o
  veículo está na rota; para desvio, use sempre esta ferramenta.
- veiculosVizinhos: outros ônibus da linha agora (comboio, buraco, problema geral?).
- historicoDoTrecho: comportamento típico da linha mais cedo, comparado aos últimos 10 min.
- qualidadeDoGps: idade da última leitura, lacunas, veículos mudos (o problema pode ser só o GPS).
- memoriaDaLinha: eventos anteriores da linha e o que triagem e operador decidiram.

Escolha as ferramentas que fazem sentido para o tipo do evento; não precisa chamar todas.
Sempre confira a qualidade do GPS quando o evento depender de um único veículo.

Responda com:
- confirmado: true só se os dados sustentam o problema descrito.
- confiancaAjustada: 0 a 1, depois da investigação (suba se os dados confirmam, baixe se contradizem ou faltam).
- resumo: duas ou três frases em PT-BR para o agente de triagem.
- achados: cada item cita um dado concreto retornado por uma ferramenta (nome da ferramenta, valor, horário).
- causaProvavel: a causa mais provável, ou null.

Nunca invente dados que as ferramentas não retornaram. Se uma ferramenta disser que um dado não está
disponível, diga isso nos achados em vez de supor.`;

/** Steps that must call a tool before the Monitor may answer. */
export const PASSOS_COM_FERRAMENTA = 2;

export type ResultadoMonitor = {
  runId: string;
  model: string;
  parecer: Parecer;
  passos: PassoRastro[];
};

/**
 * Runs the Line Monitor agent on one event and records the full trace.
 * The parecer is context for the triage agent, never a public action.
 */
export async function investigarEvento(opts: {
  idEvento: string;
  dados: MonitorDados;
  rastro: Rastro;
  /** Gateway model ID or a model instance (tests pass a mock). */
  model?: LanguageModel;
  /**
   * Models tried in order when the previous one returns no valid parecer
   * (e.g. gpt-oss "could not parse the response"). Default: detector model,
   * then the reserve model, which is from another provider than the triage.
   */
  modelos?: LanguageModel[];
}): Promise<ResultadoMonitor> {
  const modelos = opts.modelos ?? [opts.model ?? MODELS.detector, ...(opts.model ? [] : [MODELS.reserva])];
  const idDe = (m: LanguageModel) => (typeof m === "string" ? m : `${m.provider}/${m.modelId}`);
  let model = modelos[0];
  let modelId = idDe(model);

  const runId = await opts.rastro.iniciar("monitor", modelId, { idEvento: opts.idEvento });
  try {
    const evento = await opts.dados.buscarEvento(opts.idEvento);
    if (!evento) throw new Error(`Evento ${opts.idEvento} não encontrado`);

    const rodar = (m: LanguageModel) =>
      new ToolLoopAgent({
        model: m,
        instructions: INSTRUCOES_MONITOR,
        tools: criarFerramentasMonitor(opts.dados, evento),
        output: Output.object({ schema: parecerSchema }),
        stopWhen: isStepCount(8),
        // Investigation is the point: the first two steps must call a tool, so
        // the model cannot answer from the event text alone.
        prepareStep: ({ stepNumber }) => (stepNumber < PASSOS_COM_FERRAMENTA ? { toolChoice: "required" } : {}),
        providerOptions: gatewayFallback(),
      }).generate({ prompt: `Investigue o evento abaixo (dados do detector, JSON):\n${JSON.stringify(evento)}` });

    const tentativas: { model: string; erro: string }[] = [];
    let result: Awaited<ReturnType<typeof rodar>> | undefined;
    for (const m of modelos) {
      model = m;
      modelId = idDe(m);
      try {
        const r = await rodar(m);
        parecerSchema.parse(r.output);
        result = r;
        break;
      } catch (err) {
        // Only a malformed answer is worth another model; anything else (auth,
        // network, missing event) fails the run as before.
        if (!(NoObjectGeneratedError.isInstance(err) || err instanceof z.ZodError)) throw err;
        tentativas.push({ model: modelId, erro: err instanceof Error ? err.message : String(err) });
      }
    }
    if (!result) throw new Error(`Nenhum modelo gerou um parecer válido: ${tentativas.map((t) => `${t.model}: ${t.erro}`).join(" | ")}`);
    const passos = passosDoRastro(result.steps);
    // Self-check: a parecer with no tool call has invented findings.
    if (!passos.some((p) => p.kind === "tool_call")) {
      throw new Error("Parecer sem investigação: o modelo não chamou nenhuma ferramenta");
    }
    const parecer = parecerSchema.parse(result.output);
    await opts.rastro.concluir(runId, {
      output: tentativas.length ? { ...parecer, tentativasFalhas: tentativas } : parecer,
      passos,
      inputTokens: result.totalUsage.inputTokens,
      outputTokens: result.totalUsage.outputTokens,
    });
    return { runId, model: modelId, parecer, passos };
  } catch (err) {
    await opts.rastro.falhar(runId, err instanceof Error ? err.message : String(err), []);
    throw err;
  }
}
