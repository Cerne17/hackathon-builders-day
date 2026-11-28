import { describe, expect, it } from "vitest";
import { type IncidenteDeLinha, agentesPorLinha, estadoDoAgente, horaDaFaixa, panoramaDeRecorrencia, quandoSeRepete, recorrencias } from "./index";

const DIAS = ["2026-11-07", "2026-11-14", "2026-11-21", "2026-11-28"];

describe("recorrencias", () => {
  it("counts days per line + stop + type and suggests a reinforcement for recurring gaps", () => {
    const r = recorrencias(
      [
        { dia: "2026-11-07", tipo: "buraco", servico: "908", stopId: "ITA", minutoLocal: 615 },
        { dia: "2026-11-14", tipo: "buraco", servico: "908", stopId: "ITA", minutoLocal: 640 },
        { dia: "2026-11-14", tipo: "buraco", servico: "908", stopId: "ITA", minutoLocal: 650 },
        { dia: "2026-11-28", tipo: "buraco", servico: "908", stopId: "ITA", minutoLocal: 655 },
        { dia: "2026-11-07", tipo: "desvio", servico: "371", stopId: null, minutoLocal: 610 },
      ],
      DIAS,
      (id) => (id === "ITA" ? "Itaóca" : id),
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ servico: "908", tipo: "buraco", dias: ["2026-11-07", "2026-11-14", "2026-11-28"], eventos: 4, totalDias: 4, faixa: [615, 660] });
    expect(r[0].sugestao).toBe("Pedir ao superior: reforço de frota na linha 908 (ponto Itaóca) entre 10h15 e 11h, aos sábados.");
  });

  it("lists patterns on 2 of 5 days without a suggestion", () => {
    const r = recorrencias(
      [
        { dia: "a", tipo: "comboio", servico: "1", stopId: "P", minutoLocal: 600 },
        { dia: "b", tipo: "comboio", servico: "1", stopId: "P", minutoLocal: 660 },
      ],
      ["a", "b", "c", "d", "e"],
    );
    expect(r[0].sugestao).toBeNull();
    expect(r[0].faixa).toEqual([600, 660]);
  });
});

describe("faixa de horário", () => {
  it("rounds to 15-minute slots instead of whole hours", () => {
    const r = recorrencias(
      [
        { dia: "a", tipo: "comboio", servico: "1", stopId: "P", minutoLocal: 607 },
        { dia: "b", tipo: "comboio", servico: "1", stopId: "P", minutoLocal: 661 },
      ],
      ["a", "b"],
    );
    // 10:07 → 10h, 11:01 → 11h15; whole hours would say "até 12h", after the data ends.
    expect(r[0].faixa).toEqual([600, 675]);
    expect(horaDaFaixa(675)).toBe("11h15");
    expect(horaDaFaixa(600)).toBe("10h");
  });

  it("never returns an empty window", () => {
    const r = recorrencias(
      [
        { dia: "a", tipo: "comboio", servico: "1", stopId: "P", minutoLocal: 630 },
        { dia: "b", tipo: "comboio", servico: "1", stopId: "P", minutoLocal: 630 },
      ],
      ["a", "b"],
    );
    expect(r[0].faixa).toEqual([630, 645]);
  });
});

describe("panorama de recorrência", () => {
  const ev = (dia: string, tipo: "comboio" | "desvio" | "buraco", servico: string, stopId: string | null, minutoLocal: number) => ({
    dia,
    tipo,
    servico,
    stopId,
    minutoLocal,
  });
  const eventos = [
    ev("a", "desvio", "842", null, 600),
    ev("b", "desvio", "842", null, 610),
    ev("c", "desvio", "842", null, 650),
    ev("a", "comboio", "842", "P", 640),
    ev("a", "comboio", "202", "P", 641),
    ev("c", "buraco", "202", "P", 662),
    ev("b", "comboio", "371", "Q", 630),
    ev("c", "comboio", "371", "Q", 631),
  ];
  const p = panoramaDeRecorrencia(eventos, ["a", "b", "c"]);

  it("counts by type and day and by 15-minute slot, filling empty slots", () => {
    expect(p.tipos).toEqual(["comboio", "desvio", "buraco"]);
    expect(p.porTipoDia.desvio).toEqual([1, 1, 1]);
    expect(p.porTipoDia.comboio).toEqual([2, 1, 1]);
    expect(p.faixas).toEqual([600, 615, 630, 645, 660]);
    expect(p.porTipoFaixa.desvio).toEqual([2, 0, 0, 1, 0]);
  });

  it("ranks lines by days with events and asks only for lines on most days, routed by dominant type", () => {
    expect(p.linhas.map((l) => l.servico)).toEqual(["842", "202", "371"]);
    expect(p.linhas[0]).toMatchObject({ porDia: [2, 1, 1], diasComEvento: 3, eventos: 4, tipoPrincipal: "desvio", fracaoPrincipal: 0.75 });
    expect(p.linhas[0].acao?.para).toBe("dados");
    // 2 of 3 days is recurring but not chronic: listed, no request.
    expect(p.linhas[1]).toMatchObject({ diasComEvento: 2, tipoPrincipal: "buraco", acao: null });
    expect(p.linhas[2]).toMatchObject({ diasComEvento: 2, acao: null });
    expect(p.linhasAfetadas).toBe(3);
    expect(p.linhasEmTodosOsDias).toBe(1);
    expect(p.fracaoTop10).toBe(1);
  });

  it("keeps only stops with 2+ lines on 2+ days", () => {
    expect(p.pontos).toEqual([{ stopId: "P", porDia: [2, 0, 1], diasComEvento: 2, eventos: 3, servicos: ["202", "842"], tipos: ["buraco", "comboio"] }]);
  });

  it("handles no events", () => {
    expect(panoramaDeRecorrencia([], ["a"])).toMatchObject({ eventos: 0, faixas: [], linhas: [], fracaoTop10: 0 });
  });
});

describe("agentes por linha", () => {
  const base: IncidenteDeLinha = { servicos: ["371"], status: "aberto", prioridade: 1, ultimoRun: null, temTriagem: false, decidido: false };

  it("derives the agent state of an incident", () => {
    expect(estadoDoAgente(base)).toBe("aguardando_investigacao");
    expect(estadoDoAgente({ ...base, ultimoRun: "running" })).toBe("investigando");
    expect(estadoDoAgente({ ...base, ultimoRun: "failed" })).toBe("falhou");
    expect(estadoDoAgente({ ...base, status: "triado", temTriagem: true, ultimoRun: "succeeded" })).toBe("aguardando_humano");
    expect(estadoDoAgente({ ...base, decidido: true })).toBe("concluido");
  });

  it("keeps the most urgent state per line and skips closed incidents", () => {
    const r = agentesPorLinha([
      { ...base, servicos: ["371", "383"] },
      { ...base, ultimoRun: "running", prioridade: 3 },
      { ...base, servicos: ["999"], status: "decidido" },
    ]);
    expect(r).toEqual([
      { servico: "371", estado: "investigando", incidentes: 2, prioridade: 3 },
      { servico: "383", estado: "aguardando_investigacao", incidentes: 1, prioridade: 1 },
    ]);
  });
});

describe("quandoSeRepete", () => {
  it("names the weekday when every day compared is the same one, else stays generic", () => {
    expect(quandoSeRepete(["2026-01-03", "2026-01-10"])).toBe("aos sábados");
    expect(quandoSeRepete(["2026-03-10", "2026-03-17"])).toBe("às terças");
    expect(quandoSeRepete(["2026-03-10", "2026-03-11"])).toBe("nos dias analisados");
  });
});
