import { type LanguageModel, Output, generateText } from "ai";
import { z } from "zod";
import { gatewayFallback } from "../models";
import type { Evento, Triagem } from "./tipos";

/** How the warning text of an "avisar" triage was obtained. */
export type OrigemTexto = "triagem" | "complemento" | "padrao";

const PADRAO: Record<Evento["tipo"], string> = {
  buraco: "intervalo entre ônibus maior que o normal; a espera pode ser maior.",
  atraso: "ônibus com atraso em relação ao previsto.",
  viagem_nao_saiu: "uma viagem prevista pode não ter saído; a espera pode ser maior.",
  desvio: "ônibus fora do itinerário habitual; confira o ponto de embarque.",
  comboio: "ônibus passando juntos; depois deles a espera pode ser maior.",
  gps_mudo: "sem posição recente de alguns ônibus; as previsões podem variar.",
};

/** Deterministic last-resort warning, built only from the event's own fields. */
export function textoPadrao(evento: Pick<Evento, "tipo" | "servico">): string {
  return `Linha ${evento.servico}: ${PADRAO[evento.tipo]}`;
}

/**
 * An "avisar" recommendation must carry the text the operator will publish.
 * When the agent left it empty: one short, single-purpose model call writes it
 * from the agent's own justification; if that also fails, a fixed template.
 */
export async function garantirTexto(
  triagem: Triagem,
  { model, buscarEvento }: { model: LanguageModel; buscarEvento: () => Promise<Evento | null> },
): Promise<{ triagem: Triagem; origemTexto: OrigemTexto }> {
  if (triagem.recomendacao !== "avisar" || triagem.textoSugerido?.trim()) {
    return { triagem, origemTexto: "triagem" };
  }
  const evento = await buscarEvento();
  try {
    const { output } = await generateText({
      model,
      output: Output.object({ schema: z.object({ textoSugerido: z.string().min(15).max(200) }) }),
      providerOptions: gatewayFallback(),
      prompt:
        "Escreva o aviso ao passageiro de ônibus, em PT-BR, com até 200 caracteres, citando a linha e o que muda " +
        "para quem espera. Use só os dados abaixo; não invente ponto, horário nem número.\n" +
        `Evento: ${JSON.stringify(evento)}\nJustificativa da triagem: ${triagem.justificativa}`,
    });
    return { triagem: { ...triagem, textoSugerido: output.textoSugerido.trim() }, origemTexto: "complemento" };
  } catch {
    if (!evento) return { triagem, origemTexto: "triagem" };
    return { triagem: { ...triagem, textoSugerido: textoPadrao(evento) }, origemTexto: "padrao" };
  }
}
