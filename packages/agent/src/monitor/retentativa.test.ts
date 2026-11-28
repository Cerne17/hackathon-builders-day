import { describe, expect, it } from "vitest";
import { rastroEmMemoria } from "../rastro";
import { dadosMonitorEmMemoria } from "../testes/fixtures";
import { modeloRoteirizado } from "../testes/modelo-roteirizado";
import { investigarEvento } from "./agente";

const PARECER = {
  confirmado: true,
  confiancaAjustada: 0.7,
  causaProvavel: "Desvio real: veículo longe do traçado por vários minutos.",
  achados: ["trajetoDoVeiculo: 16 registros fora do traçado"],
  resumo: "Desvio confirmado pelo trajeto do veículo.",
};

describe("investigarEvento — retentativa com outro modelo", () => {
  it("usa o próximo modelo quando o primeiro devolve resposta fora do formato", async () => {
    const quebrado = modeloRoteirizado([
      { ferramenta: "trajetoDoVeiculo", input: { minutos: 15 } },
      { ferramenta: "qualidadeDoGps", input: { minutos: 15 } },
      { texto: "isto não é JSON" },
    ]);
    const reserva = modeloRoteirizado([
      { ferramenta: "trajetoDoVeiculo", input: { minutos: 15 } },
      { ferramenta: "qualidadeDoGps", input: { minutos: 15 } },
      { texto: JSON.stringify(PARECER) },
    ]);
    const { rastro, runs } = rastroEmMemoria();

    const r = await investigarEvento({
      idEvento: "ev-0003",
      dados: dadosMonitorEmMemoria(),
      rastro,
      modelos: [quebrado, reserva],
    });

    expect(r.parecer).toMatchObject({ confirmado: true });
    const run = runs.get(r.runId)!;
    expect(run.status).toBe("succeeded");
    expect((run.output as { tentativasFalhas: unknown[] }).tentativasFalhas).toHaveLength(1);
  });

  it("falha com mensagem clara quando nenhum modelo gera parecer válido", async () => {
    const quebrado = () =>
      modeloRoteirizado([
        { ferramenta: "trajetoDoVeiculo", input: { minutos: 15 } },
        { ferramenta: "qualidadeDoGps", input: { minutos: 15 } },
        { texto: "{}" },
      ]);
    const { rastro } = rastroEmMemoria();

    await expect(
      investigarEvento({ idEvento: "ev-0003", dados: dadosMonitorEmMemoria(), rastro, modelos: [quebrado(), quebrado()] }),
    ).rejects.toThrow(/Nenhum modelo gerou um parecer válido/);
  });
});
