import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { rastroEmMemoria } from "../rastro";
import { dadosMonitorEmMemoria } from "../testes/fixtures";
import { modeloRoteirizado } from "../testes/modelo-roteirizado";
import { investigarETriar } from "./pipeline";

const respostaFinal = (o: object) => ({ texto: JSON.stringify(o) });

/** Same script as modeloRoteirizado, under another provider name, to tell the two runs apart. */
function comoProvedor(m: MockLanguageModelV4, provider: string, modelId: string) {
  return new MockLanguageModelV4({ provider, modelId, doGenerate: (o) => m.doGenerate(o) });
}

describe("investigarETriar", () => {
  it("roda o Monitor (modelo A) e passa o parecer à Triagem (modelo B)", async () => {
    const dados = dadosMonitorEmMemoria();
    const { rastro, runs } = rastroEmMemoria();
    const modelMonitor = comoProvedor(
      modeloRoteirizado([
        { ferramenta: "qualidadeDoGps", input: { minutos: 15 } },
        { ferramenta: "memoriaDaLinha", input: { limite: 5 } },
        respostaFinal({
          confirmado: false,
          confiancaAjustada: 0.2,
          resumo: "SA-00087 sem leitura de GPS desde 13:56Z.",
          achados: ["qualidadeDoGps: idade da última leitura 360 s"],
          causaProvavel: "GPS mudo",
        }),
      ]),
      "mock-a",
      "monitor",
    );
    const modelTriagem = comoProvedor(
      modeloRoteirizado([
        { ferramenta: "buscarEvento", input: { idEvento: "ev-0003" } },
        respostaFinal({
          recomendacao: "nao_avisar",
          confianca: 0.7,
          textoSugerido: null,
          justificativa: "Concordo com o Monitor: o desvio vem de GPS mudo, não do ônibus.",
        }),
      ]),
      "mock-b",
      "triagem",
    );

    const r = await investigarETriar({ idEvento: "ev-0003", dados, rastro, modelMonitor, modelTriagem });

    expect(r.monitor.parecer.causaProvavel).toBe("GPS mudo");
    expect(r.triagem.triagem.recomendacao).toBe("nao_avisar");
    expect(r.monitor.model).toBe("mock-a/monitor");
    expect(r.triagem.model).toBe("mock-b/triagem");
    expect(r.monitor.model).not.toBe(r.triagem.model);

    // Two runs, in order, each with its own trace.
    expect([...runs.values()].map((run) => [run.agent, run.status])).toEqual([
      ["monitor", "succeeded"],
      ["triagem", "succeeded"],
    ]);
    const triagemRun = runs.get(r.triagem.runId)!;
    expect(triagemRun.input).toMatchObject({ idEvento: "ev-0003" });
    expect(String((triagemRun.input as { contexto: string }).contexto)).toContain("Causa provável: GPS mudo");

    // The triage model saw the parecer in its prompt.
    const promptTriagem = JSON.stringify(modelTriagem.doGenerateCalls[0].prompt);
    expect(promptTriagem).toContain("Parecer do Agente Monitor da Linha (modelo mock-a/monitor)");
    expect(promptTriagem).toContain("idade da última leitura 360 s");
  });

  it("não chama a Triagem quando o Monitor falha", async () => {
    const { rastro, runs } = rastroEmMemoria();
    const modelTriagem = modeloRoteirizado([respostaFinal({})]);

    await expect(
      investigarETriar({
        idEvento: "ev-0003",
        dados: dadosMonitorEmMemoria(),
        rastro,
        modelMonitor: modeloRoteirizado([respostaFinal({ confirmado: "talvez" })]),
        modelTriagem,
      }),
    ).rejects.toThrow();

    expect([...runs.values()].map((run) => run.agent)).toEqual(["monitor"]);
    expect(modelTriagem.doGenerateCalls).toHaveLength(0);
  });
});
