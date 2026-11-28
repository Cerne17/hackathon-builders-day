import { describe, expect, it } from "vitest";
import { type Ponto, type Tracado, VELOCIDADE_PE_MPS, montarGrafo } from "./grafo";
import { rotear } from "./rotear";

// Small hand-made network around Centro. pos(x, y): meters east / north.
const LAT0 = -22.9;
const LON0 = -43.2;
const M_LAT = 111_320;
const M_LON = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
const pos = (x: number, y: number) => ({ lat: LAT0 + y / M_LAT, lon: LON0 + x / M_LON });
const ponto = (stopId: string, x: number, y: number): Ponto => ({ stopId, nome: `Ponto ${stopId}`, ...pos(x, y) });

const linha = (shapeId: string, paradas: string[], tempo: number, intervaloS: number | null): Tracado => ({
  shapeId,
  linha: shapeId,
  destino: paradas.at(-1)!,
  intervaloS,
  paradas,
  tempoTrechoS: paradas.slice(1).map(() => tempo),
});

//   A ── B ── C ── D        L1 (120 s per segment, every 10 min)
//             ·200 m
//             E            L2: E → F → G (100 s per segment, every 5 min)
//             F
//             G = destination
//   L3: A → G direct, slow (2000 s, every 10 min)
const pontos = [
  ponto("A", 0, 0),
  ponto("B", 1000, 0),
  ponto("C", 2000, 0),
  ponto("D", 3000, 0),
  ponto("E", 2000, 200),
  ponto("F", 2000, 1200),
  ponto("G", 2000, 2200),
];
const L1 = linha("L1", ["A", "B", "C", "D"], 120, 600);
const L2 = linha("L2", ["E", "F", "G"], 100, 300);
const L3 = linha("L3", ["A", "G"], 2000, 600);

const origem = pos(0, 0);
const destino = pos(2000, 2200);

describe("rotear", () => {
  it("finds the fastest route with a walking transfer and the direct one with fewer buses", () => {
    const g = montarGrafo(pontos, [L1, L2, L3]);
    const r = rotear(g, { origem, destino });

    const caminhada = 200 / VELOCIDADE_PE_MPS;
    expect(r.maisRapida).not.toBeNull();
    expect(r.maisRapida!.totalS).toBeCloseTo(300 + 240 + caminhada + 150 + 200, 0);
    expect(r.maisRapida!.embarques).toBe(2);
    expect(r.maisRapida!.baldeacoes).toBe(1);
    expect(r.maisRapida!.pernas.map((p) => (p.tipo === "onibus" ? p.linha : "pe"))).toEqual(["L1", "pe", "L2"]);

    const l1 = r.maisRapida!.pernas[0];
    expect(l1.tipo === "onibus" && l1.paradas.map((p) => p.stopId)).toEqual(["A", "B", "C"]);
    expect(l1.tipo === "onibus" && l1.esperaS).toBe(300);
    expect(r.maisRapida!.aPeM).toBeCloseTo(200, 0);

    expect(r.menosBaldeacoes).not.toBeNull();
    expect(r.menosBaldeacoes!.embarques).toBe(1);
    expect(r.menosBaldeacoes!.totalS).toBeCloseTo(300 + 2000, 0);
  });

  it("k = 1 allows only one bus", () => {
    const g = montarGrafo(pontos, [L1, L2, L3]);
    const r = rotear(g, { origem, destino, k: 1 });
    expect(r.maisRapida!.pernas.map((p) => (p.tipo === "onibus" ? p.linha : "pe"))).toEqual(["L3"]);
    expect(r.menosBaldeacoes).toBeNull();
    expect(r.porRodada).toHaveLength(1);
  });

  it("walks to a transfer stop when a bus also reaches it more slowly", () => {
    const g = montarGrafo(pontos, [L1, L2, linha("L4", ["A", "E"], 900, 600)]);
    const { maisRapida } = rotear(g, { origem, destino, k: 2 });

    expect(maisRapida?.pernas.map((p) => p.tipo === "onibus" ? p.linha : "pe")).toEqual(["L1", "pe", "L2"]);
    expect(maisRapida?.totalS).toBeCloseTo(300 + 240 + 200 / VELOCIDADE_PE_MPS + 150 + 200, 0);
  });

  it("returns nothing when the only connection needs more buses than k", () => {
    const g = montarGrafo(pontos, [L1, L2]);
    expect(rotear(g, { origem, destino, k: 1 }).maisRapida).toBeNull();
    expect(rotear(g, { origem, destino, k: 2 }).maisRapida?.embarques).toBe(2);
  });

  it("skips lines with no service at the query time", () => {
    const g = montarGrafo(pontos, [L1, { ...L2, intervaloS: null }, L3]);
    const r = rotear(g, { origem, destino });
    expect(r.maisRapida!.pernas.map((p) => (p.tipo === "onibus" ? p.linha : "pe"))).toEqual(["L3"]);
  });

  it("uses the real ETA only for the first boarding", () => {
    const g = montarGrafo(pontos, [L1, L2, L3]);
    const r = rotear(g, {
      origem,
      destino,
      esperaInicial: (shapeId) => (shapeId === "L1" ? 30 : shapeId === "L2" ? 0 : undefined),
    });
    const [primeira, , segunda] = r.maisRapida!.pernas;
    expect(primeira.tipo === "onibus" && [primeira.esperaS, primeira.fonteEspera]).toEqual([30, "eta"]);
    // L2 is a transfer: planned wait (headway ÷ 2), not the ETA callback.
    expect(segunda.tipo === "onibus" && [segunda.esperaS, segunda.fonteEspera]).toEqual([150, "intervalo"]);
  });

  it("keeps the first boarding ETA when scanning the same line in later rounds", () => {
    const direto = { ...linha("direto", ["B", "A", "C"], 120, 20), tempoTrechoS: [1_000, 120] };
    const g = montarGrafo(pontos, [direto, linha("volta", ["A", "B"], 120, 20)]);
    const { maisRapida } = rotear(g, {
      origem,
      destino: pos(2000, 0),
      k: 2,
      esperaInicial: (shapeId) => shapeId === "direto" ? 600 : undefined,
    });

    expect(maisRapida).toMatchObject({ totalS: 720, embarques: 1, pernas: [{ linha: "direto", fonteEspera: "eta" }] });
  });

  it("limits the number of buses to k across a chain of three lines", () => {
    // X → Y (M1), walk to Y', Y' → Z (M2), walk to Z', Z' → W (M3)
    const cadeia = [ponto("X", 0, 0), ponto("Y", 3000, 0), ponto("Y2", 3000, 300), ponto("Z", 3000, 3300), ponto("Z2", 3300, 3300), ponto("W", 6300, 3300)];
    const g = montarGrafo(cadeia, [
      linha("M1", ["X", "Y"], 300, 600),
      linha("M2", ["Y2", "Z"], 300, 600),
      linha("M3", ["Z2", "W"], 300, 600),
    ]);
    const op = { origem: pos(0, 0), destino: pos(6300, 3300) };
    expect(rotear(g, { ...op, k: 2 }).maisRapida).toBeNull();
    const r = rotear(g, { ...op, k: 3 });
    expect(r.maisRapida!.embarques).toBe(3);
    expect(r.maisRapida!.pernas.filter((p) => p.tipo === "pe")).toHaveLength(2);
    expect(Math.abs(r.maisRapida!.totalS - (3 * (300 + 300) + (2 * 300) / VELOCIDADE_PE_MPS))).toBeLessThan(5);
  });

  it("caps k at 5 and handles loop shapes that repeat a stop", () => {
    const g = montarGrafo(pontos, [linha("LOOP", ["A", "B", "A", "C", "E", "G"], 100, 200), L1]);
    const r = rotear(g, { origem, destino, k: 99 });
    expect(r.porRodada).toHaveLength(5);
    expect(r.maisRapida!.pernas[0].tipo).toBe("onibus");
    // Waiting at A for the loop's second pass (100 s) beats riding the loop (200 s).
    expect(r.maisRapida!.embarques).toBe(1);
    expect(r.maisRapida!.totalS).toBeCloseTo(100 + 3 * 100, 0);
    const p = r.maisRapida!.pernas[0];
    expect(p.tipo === "onibus" && p.paradas.map((x) => x.stopId)).toEqual(["A", "C", "E", "G"]);
  });

  it("answers on a 1000-shape synthetic grid in well under a second", () => {
    const pts: Ponto[] = [];
    const lado = 60;
    for (let i = 0; i < lado; i++) for (let j = 0; j < lado; j++) pts.push(ponto(`${i}_${j}`, i * 350, j * 350));
    const trs: Tracado[] = [];
    for (let i = 0; i < lado; i++) {
      const linhaH = Array.from({ length: lado }, (_, j) => `${i}_${j}`);
      const linhaV = Array.from({ length: lado }, (_, j) => `${j}_${i}`);
      for (let v = 0; v < 8; v++) {
        trs.push(linha(`H${i}_${v}`, linhaH, 60 + v, 600));
        trs.push(linha(`V${i}_${v}`, linhaV, 60 + v, 600));
      }
    }
    const g = montarGrafo(pts, trs);
    const t0 = performance.now();
    const r = rotear(g, { origem: pos(0, 0), destino: pos(59 * 350, 59 * 350) });
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(r.maisRapida!.embarques).toBe(2);
  });
});
