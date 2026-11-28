import type { Posicao } from "@repo/gps";
import { describe, expect, it } from "vitest";
import { criarDetector } from "./detector";
import type { Evento } from "./evento";
import { gtfsDeTeste, MIN, pos, ponto, T0, viagem } from "./fixtures";
import { LIMIARES } from "./limiares";
import { referenciaVazia } from "./referencia";
import {
  indicioComboio,
  regraBuraco,
  regraComboio,
  regraDesvio,
  regraGpsMudo,
  regraViagemNaoSaiu,
  type Passagem,
} from "./regras";

/** Feeds every position up front and advances minute by minute, like the script. */
function rodar(posicoes: Posicao[], minutos: number, gtfs = gtfsDeTeste()): Evento[] {
  const det = criarDetector({ gtfs, referencia: referenciaVazia(), fonte: "teste.jsonl" });
  for (const p of posicoes) det.adicionar(p);
  for (let m = 1; m <= minutos; m++) det.avancar(T0 + m * MIN);
  return det.eventos();
}

const doTipo = (ev: Evento[], tipo: Evento["tipo"]) => ev.filter((e) => e.tipo === tipo);

const gtfs = gtfsDeTeste();
const leste = gtfs.tracados.get("s-leste")!;
const ctx = { tracado: leste, fonte: "teste.jsonl" };
const passagem = (idVeiculo: string, indice: number, t: number): Passagem => ({
  idVeiculo,
  servico: "100",
  shapeId: "s-leste",
  stopId: `P${indice}`,
  nomePonto: `Ponto ${indice}`,
  indicePonto: indice,
  t,
  leituraAntes: t - 10_000,
  leituraDepois: t + 5_000,
});

describe("regra buraco", () => {
  const ref = { planejadoS: 600, historicoS: 540 };

  it("flags a gap far above the reference, citing both passages", () => {
    const r = regraBuraco(passagem("A", 3, T0), passagem("B", 3, T0 + 31 * MIN), ref, ctx)!;
    expect(r.tipo).toBe("buraco");
    expect(r.stopId).toBe("P3");
    expect(r.descricao).toBe("Intervalo de 31 min no ponto Ponto 3, sentido Leste. Planejado: 10 min; mediana de sábados anteriores: 9 min.");
    expect(r.evidencia).toContain("A às 13:00:00Z");
    expect(r.evidencia).toContain("B às 13:31:00Z");
    expect(r.confianca).toBeGreaterThan(0.5);
    expect(r.modeloDetector).toBe("regra-intervalo-v1");
  });

  it("stays quiet for normal gaps, at terminals and when another bus was seen at the stop", () => {
    expect(regraBuraco(passagem("A", 3, T0), passagem("B", 3, T0 + 20 * MIN), ref, ctx)).toBeNull();
    expect(regraBuraco(passagem("A", 0, T0), passagem("B", 0, T0 + 40 * MIN), ref, ctx)).toBeNull();
    expect(regraBuraco(passagem("A", 3, T0), passagem("B", 3, T0 + 40 * MIN), ref, ctx, LIMIARES.buraco, ["C"])).toBeNull();
    expect(regraBuraco(passagem("A", 3, T0), passagem("B", 3, T0 + 40 * MIN), { planejadoS: null, historicoS: null }, ctx)).toBeNull();
  });
});

describe("regra comboio", () => {
  const ref = { planejadoS: 900, historicoS: 600 };

  it("needs the pair together at several stops", () => {
    const ind = [2, 3, 4].map((i) => indicioComboio(passagem("A", i, T0 + i * MIN), passagem("B", i, T0 + i * MIN + 40_000), ref, ctx)!);
    expect(ind.every(Boolean)).toBe(true);
    expect(regraComboio(ind.slice(0, 2), ctx)).toBeNull();
    const r = regraComboio(ind, ctx)!;
    expect(r.tipo).toBe("comboio");
    expect(r.idVeiculo).toBe("A");
    expect(r.stopId).toBe("P4");
    expect(r.descricao).toContain("(A e B) passaram juntos por 3 pontos, com 40 s de diferença");
    expect(r.evidencia).toContain("Ponto 2 (P2): A às 13:02:00Z e B às 13:02:40Z");
  });

  it("ignores close passages when buses are frequent anyway", () => {
    expect(indicioComboio(passagem("A", 3, T0), passagem("B", 3, T0 + 40_000), { planejadoS: 300, historicoS: null }, ctx)).toBeNull();
    expect(indicioComboio(passagem("A", 3, T0), passagem("B", 3, T0 + 150_000), ref, ctx)).toBeNull();
    expect(indicioComboio(passagem("A", 3, T0), passagem("A", 3, T0 + 10_000), ref, ctx)).toBeNull();
  });
});

describe("regra desvio", () => {
  const fora = Array.from({ length: 13 }, (_, i) => ({ t: T0 + i * 15_000, ...ponto(1000 + i * 100, 500), afastamentoM: 500 }));
  const c = { ...ctx, estavaNoTracado: true, ultimaNoTracado: T0 - 15_000, distanciaOutroTracadoM: Infinity };

  it("flags a moving vehicle far from its shape for minutes", () => {
    const r = regraDesvio("A", fora, c)!;
    expect(r.tipo).toBe("desvio");
    expect(r.descricao).toBe("Veículo a mais de 300 m do traçado s-leste (sentido Leste) por 3 min seguidos, chegando a 500 m dele.");
    expect(r.evidencia).toContain("13 registros de A entre 13:00:00Z e 13:03:00Z");
    expect(r.modeloDetector).toBe("distancia-ao-shape-v1");
  });

  it("stays quiet when short, parked, on another shape of the line, or never on its shape", () => {
    expect(regraDesvio("A", fora.slice(0, 8), c)).toBeNull();
    expect(regraDesvio("A", fora.map((f) => ({ ...f, ...ponto(1000, 500) })), c)).toBeNull();
    expect(regraDesvio("A", fora, { ...c, distanciaOutroTracadoM: 20 })).toBeNull();
    expect(regraDesvio("A", fora, { ...c, estavaNoTracado: false, ultimaNoTracado: null })).toBeNull();
  });
});

describe("regra gps mudo", () => {
  const u = {
    idVeiculo: "A",
    registradoEm: T0,
    recebidoEm: T0,
    distNoTracadoM: 2500,
    afastamentoM: 5,
    deslocamentoRecenteM: 1200,
    leiturasRecentes: 20,
  };

  it("flags a vehicle silent mid-route", () => {
    const r = regraGpsMudo(u, T0 + 7 * MIN, ctx)!;
    expect(r.tipo).toBe("gps_mudo");
    expect(r.idVeiculo).toBe("A");
    expect(r.descricao).toContain("sem enviar GPS há 7 min");
    expect(r.evidencia).toContain("último registro de A às 13:00:00Z");
  });

  it("stays quiet for short silences, terminals, parked or off-shape vehicles", () => {
    expect(regraGpsMudo(u, T0 + 4 * MIN, ctx)).toBeNull();
    expect(regraGpsMudo(u, T0 + 40 * MIN, ctx)).toBeNull();
    expect(regraGpsMudo({ ...u, distNoTracadoM: 300 }, T0 + 7 * MIN, ctx)).toBeNull();
    expect(regraGpsMudo({ ...u, deslocamentoRecenteM: 20 }, T0 + 7 * MIN, ctx)).toBeNull();
    expect(regraGpsMudo({ ...u, afastamentoM: 400 }, T0 + 7 * MIN, ctx)).toBeNull();
  });
});

describe("regra viagem não saiu", () => {
  const g = gtfsDeTeste({ intervaloS: 300 });
  const tracados = g.tracadosPorServico.get("100")!;

  it("flags a line running far fewer vehicles than planned, with low confidence", () => {
    // s-leste: 30 min trip every 5 min = 6 vehicles (s-oeste has no stop_times, so no duration).
    const r = regraViagemNaoSaiu("100", ["A"], tracados, T0 + 30 * MIN, "teste.jsonl")!;
    expect(r.tipo).toBe("viagem_nao_saiu");
    expect(r.descricao).toBe("Linha 100 com 1 veículo em circulação às 10:30 (hora do Rio). A programação indica cerca de 6; podem faltar 5 viagens.");
    expect(r.confianca).toBeLessThanOrEqual(0.45);
  });

  it("stays quiet with enough vehicles, none at all, or nothing planned", () => {
    expect(regraViagemNaoSaiu("100", ["A", "B", "C", "D"], tracados, T0 + 30 * MIN, "x")).toBeNull();
    expect(regraViagemNaoSaiu("100", [], tracados, T0 + 30 * MIN, "x")).toBeNull();
    expect(regraViagemNaoSaiu("100", ["A"], tracados, T0 + 5 * 60 * MIN, "x")).toBeNull();
  });
});

describe("criarDetector", () => {
  it("detects a headway gap once, when the closing reading becomes available", () => {
    const ev = rodar([...viagem("A", T0, 10), ...viagem("B", T0 + 30 * MIN, 10)], 45);
    const b = doTipo(ev, "buraco");
    expect(b).toHaveLength(1);
    // B reaches P2 (1000 m) with its 13:32:00 reading, received in minute 13:32: known at 13:33.
    expect(b[0]!.detectadoEm).toBe("2026-01-03T13:33:00Z");
    expect(b[0]!.stopId).toBe("P2");
    expect(ev).toHaveLength(1);
  });

  it("respects the availability rule for late-received readings", () => {
    const tarde = viagem("B", T0 + 30 * MIN, 10).map((p) => ({ ...p, recebidoEm: p.recebidoEm + 3 * MIN }));
    const b = doTipo(rodar([...viagem("A", T0, 10), ...tarde], 45), "buraco");
    expect(b).toHaveLength(1);
    expect(b[0]!.detectadoEm).toBe("2026-01-03T13:36:00Z");
  });

  it("drops the gap when another bus of the line (without shape) served the stops", () => {
    const semShape = viagem("C", T0 + 15 * MIN, 10).map((p) => ({ ...p, shapeId: null }));
    const ev = rodar([...viagem("A", T0, 10), ...semShape, ...viagem("B", T0 + 30 * MIN, 10)], 45);
    expect(doTipo(ev, "buraco")).toHaveLength(0);
  });

  it("detects bunching once per pair, deterministically", () => {
    const entrada = [...viagem("A", T0, 10), ...viagem("B", T0 + 30_000, 10)];
    const ev = rodar(entrada, 15);
    const c = doTipo(ev, "comboio");
    expect(c).toHaveLength(1);
    expect(c[0]!.detectadoEm).toBe("2026-01-03T13:05:00Z");
    expect(c[0]!.idVeiculo).toBe("A");
    expect(rodar(entrada, 15)).toEqual(ev);
    expect(c[0]!.idEvento).toMatch(/^ev-[0-9a-f]{12}$/);
  });

  it("detects a detour, unless the vehicle is on another shape of the line", () => {
    const trajeto: Posicao[] = [];
    for (let s = 0; s <= 11 * 60; s += 15) {
      const d = (500 * s) / 60;
      const fora = s > 120 && s <= 8 * 60;
      trajeto.push(pos("D", T0 + s * 1000, d, { norteM: fora ? 500 : 0 }));
    }
    const d = doTipo(rodar(trajeto, 15), "desvio");
    expect(d).toHaveLength(1);
    expect(d[0]!.idVeiculo).toBe("D");
    expect(d[0]!.evidencia).toContain("último registro no traçado às 13:02:00Z");
    expect(doTipo(rodar(trajeto, 15, gtfsDeTeste({ outroTracadoNorteM: 500 })), "desvio")).toHaveLength(0);
  });

  it("detects GPS silence mid-route once", () => {
    const ev = rodar(viagem("M", T0, 5), 25);
    const m = doTipo(ev, "gps_mudo");
    expect(m).toHaveLength(1);
    // Last reading 13:05:00Z; more than 5 min of silence at 13:11.
    expect(m[0]!.detectadoEm).toBe("2026-01-03T13:11:00Z");
    expect(m[0]!.idVeiculo).toBe("M");
  });

  it("never dates an event after the instant that produced it", () => {
    const det = criarDetector({ gtfs, fonte: "x" });
    for (const p of [...viagem("A", T0, 10), ...viagem("B", T0 + 30_000, 10), ...viagem("M", T0, 5)]) det.adicionar(p);
    for (let m = 1; m <= 20; m++) {
      const t = T0 + m * MIN;
      for (const e of det.avancar(t)) expect(Date.parse(e.detectadoEm)).toBeLessThanOrEqual(t);
    }
  });
});
