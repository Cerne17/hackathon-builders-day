import { describe, expect, it } from "vitest";
import { type TracadoCamada, esperaPorPonto, lentidaoPorTrecho, tempoTipico } from "./index";

// 5 stops 500 m apart, 60 s per segment, every 10 min.
const tr: TracadoCamada = {
  shapeId: "s1",
  paradas: [0, 500, 1000, 1500, 2000].map((distM, i) => ({ stopId: `p${i}`, distM })),
  medianaS: [60, 60, 60, 60],
  intervaloS: 600,
};
const min = 60_000;

describe("tempoTipico", () => {
  it("prorates partial segments", () => {
    expect(tempoTipico(tr, 250, 1000)).toBeCloseTo(90);
    expect(tempoTipico(tr, 0, 2000)).toBe(240);
  });
});

describe("lentidaoPorTrecho", () => {
  it("compares the vehicle's time with the typical time on the stretch it covered", () => {
    // 1000 m in 4 min, typical 2 min → twice as slow on segments 0 and 1.
    const r = lentidaoPorTrecho(tr, [{ idVeiculo: "v", posicoes: [{ t: 0, distM: 0 }, { t: 4 * min, distM: 1000 }] }]);
    expect(r).toEqual([
      { shapeId: "s1", seqDe: 0, razao: 2, veiculos: 1 },
      { shapeId: "s1", seqDe: 1, razao: 2, veiculos: 1 },
    ]);
  });

  it("takes the median over vehicles and skips ones that barely moved", () => {
    const r = lentidaoPorTrecho(tr, [
      { idVeiculo: "a", posicoes: [{ t: 0, distM: 1000 }, { t: 2 * min, distM: 1500 }] }, // 2×
      { idVeiculo: "b", posicoes: [{ t: 0, distM: 1000 }, { t: 1 * min, distM: 1500 }] }, // too short in time
      { idVeiculo: "c", posicoes: [{ t: 0, distM: 1000 }, { t: 3 * min, distM: 2000 }] }, // 1.5×
      { idVeiculo: "d", posicoes: [{ t: 0, distM: 1000 }, { t: 5 * min, distM: 1100 }] }, // parked
    ]);
    expect(r.find((x) => x.seqDe === 2)).toEqual({ shapeId: "s1", seqDe: 2, razao: 1.75, veiculos: 2 });
    expect(r.find((x) => x.seqDe === 3)).toEqual({ shapeId: "s1", seqDe: 3, razao: 1.5, veiculos: 1 });
  });
});

describe("esperaPorPonto", () => {
  it("uses the nearest bus upstream, else the next departure", () => {
    const r = esperaPorPonto(tr, [1000]);
    expect(r.map((x) => [x.stopId, x.fonte, Math.round(x.esperaS)])).toEqual([
      ["p0", "planejado", 300],
      ["p1", "planejado", 360],
      ["p2", "veiculo", 0],
      ["p3", "veiculo", 60],
      ["p4", "veiculo", 120],
    ]);
  });

  it("flags a gap: the next bus is far behind", () => {
    const longa: TracadoCamada = { ...tr, paradas: tr.paradas.map((p, i) => ({ ...p, distM: i * 5000 })), medianaS: [600, 600, 600, 600], intervaloS: 300 };
    const r = esperaPorPonto(longa, [0]);
    expect(r.at(-1)!.razao).toBe(8);
  });

  it("returns nothing when the line has no planned trip now", () => {
    expect(esperaPorPonto({ ...tr, intervaloS: null }, [0])).toEqual([]);
  });
});
