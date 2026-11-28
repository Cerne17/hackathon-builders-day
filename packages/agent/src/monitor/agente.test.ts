import { describe, expect, it } from "vitest";
import { rastroEmMemoria } from "../rastro";
import { dadosMonitorEmMemoria } from "../testes/fixtures";
import { modeloRoteirizado } from "../testes/modelo-roteirizado";
import { investigarEvento } from "./agente";

const respostaFinal = (o: object) => ({ texto: JSON.stringify(o) });

const PARECER = {
  confirmado: false,
  confiancaAjustada: 0.25,
  resumo: "SA-00087 está parado com GPS sem leitura desde 13:56Z; os outros ônibus da linha seguem no traçado.",
  achados: [
    "qualidadeDoGps: última leitura de SA-00087 há 360 s (13:56Z)",
    "veiculosVizinhos: SA-00100 e SA-00101 andando a 22 km/h",
  ],
  causaProvavel: "GPS mudo",
};

const resultados = (passos: { kind: string; toolName: string | null; payload: unknown }[], nome: string) =>
  passos.find((p) => p.kind === "tool_result" && p.toolName === nome)?.payload as Record<string, any>;

describe("investigarEvento", () => {
  it("investiga com as ferramentas, devolve o parecer validado e grava o rastro", async () => {
    const dados = dadosMonitorEmMemoria();
    const { rastro, runs } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "trajetoDoVeiculo", input: { minutos: 15 } },
      { ferramenta: "qualidadeDoGps", input: { minutos: 15 } },
      { ferramenta: "veiculosVizinhos", input: { raioM: 5000 } },
      { ferramenta: "historicoDoTrecho", input: { minutos: 60, porTracado: true } },
      { ferramenta: "memoriaDaLinha", input: { limite: 5 } },
      respostaFinal(PARECER),
    ]);

    const r = await investigarEvento({ idEvento: "ev-0003", dados, rastro, model });

    expect(r.parecer).toEqual(PARECER);
    expect(r.model).toBe("mock/roteiro");
    expect(dados.chamadas[0]).toBe("buscarEvento:ev-0003");

    const run = runs.get(r.runId)!;
    expect(run.agent).toBe("monitor");
    expect(run.status).toBe("succeeded");
    expect(run.passos.filter((p) => p.kind === "tool_call").map((p) => p.toolName)).toEqual([
      "trajetoDoVeiculo",
      "qualidadeDoGps",
      "veiculosVizinhos",
      "historicoDoTrecho",
      "memoriaDaLinha",
    ]);

    // Availability rule: nothing after the event's detectado_em (14:02Z) reaches the agent.
    const ate = Date.parse("2026-01-03T14:02:00Z");
    const trajeto = resultados(run.passos, "trajetoDoVeiculo");
    expect(trajeto.posicoes).toHaveLength(16);
    for (const p of trajeto.posicoes) expect(Date.parse(p.instante)).toBeLessThanOrEqual(ate);

    const gps = resultados(run.passos, "qualidadeDoGps");
    expect(gps.veiculo).toMatchObject({ idVeiculo: "SA-00087", idadeUltimaLeituraS: 360, mudo: true });
    expect(gps.linha).toMatchObject({ veiculos: 3, veiculosMudos: 1 });

    const vizinhos = resultados(run.passos, "veiculosVizinhos");
    expect(vizinhos.vizinhos.map((v: { idVeiculo: string }) => v.idVeiculo).sort()).toEqual(["SA-00100", "SA-00101"]);

    const historico = resultados(run.passos, "historicoDoTrecho");
    expect(historico.shapeId).toBe("n2a4");
    expect(historico.referencia).toMatchObject({ fonte: "posicoes_replay", gtfsDisponivel: false });
    expect(Date.parse(historico.ultimos10Min.ate)).toBe(ate);

    // ev-0001 (14:08Z) is after this event, so it is not in the line's memory.
    expect(resultados(run.passos, "memoriaDaLinha")).toEqual([]);
  });

  it("lembra eventos anteriores com a decisão e lida com evento sem veículo", async () => {
    const { rastro, runs } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "memoriaDaLinha", input: {} },
      { ferramenta: "trajetoDoVeiculo", input: {} },
      { ferramenta: "veiculosVizinhos", input: {} },
      respostaFinal({ ...PARECER, confirmado: true, confiancaAjustada: 0.7, causaProvavel: null }),
    ]);

    const r = await investigarEvento({ idEvento: "ev-0001", dados: dadosMonitorEmMemoria(), rastro, model });

    expect(r.parecer.confirmado).toBe(true);
    const passos = runs.get(r.runId)!.passos;
    expect(resultados(passos, "memoriaDaLinha")).toEqual([
      expect.objectContaining({ idEvento: "ev-0003", recomendacao: "nao_avisar", decisaoHumana: "aceitou" }),
    ]);
    expect(resultados(passos, "trajetoDoVeiculo")).toEqual({ erro: "Evento sem veículo; informe idVeiculo." });
    expect(resultados(passos, "veiculosVizinhos")).toMatchObject({ referencia: null, veiculosDaLinha: 3 });
  });

  it("marca o run como falho quando o modelo devolve saída fora do schema", async () => {
    const { rastro, runs } = rastroEmMemoria();
    const model = modeloRoteirizado([respostaFinal({ confirmado: "sim", confiancaAjustada: 3 })]);

    await expect(
      investigarEvento({ idEvento: "ev-0003", dados: dadosMonitorEmMemoria(), rastro, model }),
    ).rejects.toThrow();

    const [run] = [...runs.values()];
    expect(run.agent).toBe("monitor");
    expect(run.status).toBe("failed");
  });

  it("mede a distância real do veículo ao traçado GTFS", async () => {
    const { rastro, runs } = rastroEmMemoria();
    const model = modeloRoteirizado([
      { ferramenta: "distanciaAoTracado", input: { minutos: 15 } },
      { ferramenta: "trajetoDoVeiculo", input: { minutos: 15 } },
      respostaFinal({ ...PARECER, confirmado: true, achados: ["distanciaAoTracado: ~400 m do n2a4"] }),
    ]);

    const r = await investigarEvento({ idEvento: "ev-0003", dados: dadosMonitorEmMemoria(), rastro, model });

    const d = resultados(runs.get(r.runId)!.passos, "distanciaAoTracado");
    expect(d.maxDistanciaM).toBeGreaterThan(350);
    expect(d.maxDistanciaM).toBeLessThan(450);
    expect(d.leiturasForaDoTracado).toBeGreaterThan(0);
    // Only readings known by the event instant, one per reading time.
    expect(d.leituras.every((l: { registradoEm: string }) => l.registradoEm <= "2026-01-03T14:02:00Z")).toBe(true);
    expect(new Set(d.leituras.map((l: { registradoEm: string }) => l.registradoEm)).size).toBe(d.leituras.length);
  });

  it("rejeita parecer sem investigação, mesmo com saída válida no schema", async () => {
    const { rastro, runs } = rastroEmMemoria();
    // A model that answers straight from the event text, inventing findings.
    const model = modeloRoteirizado([respostaFinal(PARECER)]);

    await expect(
      investigarEvento({ idEvento: "ev-0003", dados: dadosMonitorEmMemoria(), rastro, model }),
    ).rejects.toThrow();

    const [run] = [...runs.values()];
    expect(run.status).toBe("failed");
  });

  it("marca o run como falho quando o evento não existe", async () => {
    const { rastro, runs } = rastroEmMemoria();

    await expect(
      investigarEvento({ idEvento: "nao-existe", dados: dadosMonitorEmMemoria(), rastro, model: modeloRoteirizado([]) }),
    ).rejects.toThrow("Evento nao-existe não encontrado");

    expect([...runs.values()][0]).toMatchObject({ status: "failed", erro: "Evento nao-existe não encontrado" });
  });
});
