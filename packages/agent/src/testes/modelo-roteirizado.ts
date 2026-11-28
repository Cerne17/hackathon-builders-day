import { MockLanguageModelV4 } from "ai/test";

type Resposta =
  | { ferramenta: string; input: unknown }
  | { texto: string };

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
};

/**
 * A fake model that plays a fixed script, one response per step: tool calls
 * first, then the final text. Deterministic, free, no network.
 */
export function modeloRoteirizado(roteiro: Resposta[]) {
  let passo = 0;
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "roteiro",
    doGenerate: async () => {
      const r = roteiro[Math.min(passo++, roteiro.length - 1)];
      if ("ferramenta" in r) {
        return {
          content: [
            { type: "tool-call", toolCallId: `call-${passo}`, toolName: r.ferramenta, input: JSON.stringify(r.input) },
          ],
          finishReason: { unified: "tool-calls", raw: undefined },
          usage,
          warnings: [],
        };
      }
      return {
        content: [{ type: "text", text: r.texto }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
      };
    },
  });
}
