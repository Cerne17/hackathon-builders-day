import type { LanguageModel } from "ai";
import type { Rastro } from "../rastro";
import { type ResultadoTriagem, triarEvento } from "../triagem/agente";
import type { TriagemDados } from "../triagem/tipos";
import { type ResultadoMonitor, investigarEvento } from "./agente";
import type { MonitorDados, Parecer } from "./tipos";

/** Formats the Monitor's parecer as context for the triage prompt. */
export function contextoDoParecer(parecer: Parecer, modelo: string): string {
  return [
    `Parecer do Agente Monitor da Linha (modelo ${modelo}):`,
    `- Confirmado: ${parecer.confirmado ? "sim" : "não"}`,
    `- Confiança ajustada: ${parecer.confiancaAjustada}`,
    `- Causa provável: ${parecer.causaProvavel ?? "sem indício"}`,
    `- Resumo: ${parecer.resumo}`,
    "- Achados:",
    ...parecer.achados.map((a) => `  - ${a}`),
  ].join("\n");
}

export type ResultadoInvestigacao = {
  monitor: ResultadoMonitor;
  triagem: ResultadoTriagem;
};

/**
 * Level 3 chain: the Line Monitor (model A, MODELS.detector) investigates the
 * event, then the triage agent (model B, MODELS.triagem, another provider)
 * decides with the parecer as extra context. Each run has its own trace.
 */
export async function investigarETriar(opts: {
  idEvento: string;
  dados: MonitorDados & TriagemDados;
  rastro: Rastro;
  /** Overrides for tests; default to MODELS.detector and MODELS.triagem. */
  modelMonitor?: LanguageModel;
  modelTriagem?: LanguageModel;
}): Promise<ResultadoInvestigacao> {
  const monitor = await investigarEvento({
    idEvento: opts.idEvento,
    dados: opts.dados,
    rastro: opts.rastro,
    model: opts.modelMonitor,
  });
  const triagem = await triarEvento({
    idEvento: opts.idEvento,
    dados: opts.dados,
    rastro: opts.rastro,
    model: opts.modelTriagem,
    contexto: contextoDoParecer(monitor.parecer, monitor.model),
  });
  return { monitor, triagem };
}
