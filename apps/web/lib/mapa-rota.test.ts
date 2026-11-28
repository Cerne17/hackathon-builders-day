import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { CORES_MAPA } from "@repo/brand/mapa";
import type { RotaApi } from "@repo/shared";
import { ALTURA, LARGURA, TILE, enquadrarRota } from "./mapa-rota";

const a = { stopId: "A", nome: "Praça Tiradentes", lat: -22.906, lon: -43.183 };
const m = { stopId: "M", nome: "Meio", lat: -22.909, lon: -43.205 };
const b = { stopId: "B", nome: "Maracanã", lat: -22.912, lon: -43.23 };
const casa = { stopId: null, nome: "sua localização", lat: -22.9045, lon: -43.1815 };
const rota: RotaApi = {
  totalS: 900, embarques: 1, baldeacoes: 0, aPeM: 200,
  pernas: [
    { tipo: "pe", de: casa, para: a, distM: 200, duracaoS: 150 },
    { tipo: "onibus", shapeId: "s", linha: "238", destino: null, esperaS: 0, fonteEspera: "eta", viagemS: 600, paradas: [a, m, b] },
  ],
};
const dentro = ([x, y]: [number, number]) => x > 0 && x < LARGURA && y > 0 && y < ALTURA;

test("enquadra a rota inteira com partida e chegada nas pontas", () => {
  const q = enquadrarRota(rota)!;
  assert.ok(q.zoom >= 10 && q.zoom <= 17);
  assert.deepEqual(q.trechos.map((t) => [t.tipo, t.linha, t.pontos.length]), [["pe", undefined, 2], ["onibus", "238", 3]]);
  for (const t of q.trechos) for (const p of t.pontos) assert.ok(dentro(p), `${p} fora da imagem`);
  assert.deepEqual(q.partida, q.trechos[0].pontos[0]);
  assert.deepEqual(q.chegada, q.trechos[1].pontos[2]);
  // Leste para oeste: a chegada no Maracanã fica à esquerda da partida no Centro.
  assert.ok(q.chegada[0] < q.partida[0]);
});

test("os tiles cobrem a imagem toda sem buracos", () => {
  const q = enquadrarRota(rota)!;
  for (const [x, y] of [[0, 0], [LARGURA - 1, 0], [0, ALTURA - 1], [LARGURA - 1, ALTURA - 1], [LARGURA / 2, ALTURA / 2]]) {
    assert.ok(q.tiles.some((t) => x >= t.esquerda && x < t.esquerda + TILE && y >= t.topo && y < t.topo + TILE), `${x},${y} sem tile`);
  }
  assert.ok(q.tiles.every((t) => t.z === q.zoom));
});

test("rota curta ganha zoom maior que rota longa; rota vazia não vira mapa", () => {
  const curta: RotaApi = { ...rota, pernas: [rota.pernas[0]] };
  assert.ok(enquadrarRota(curta)!.zoom > enquadrarRota(rota)!.zoom);
  assert.equal(enquadrarRota({ ...rota, pernas: [] }), null);
});

test("cores do mapa iguais aos tokens claros da marca", () => {
  const css = readFileSync(createRequire(import.meta.url).resolve("@repo/brand/tokens.css"), "utf8");
  const raiz = css.slice(css.indexOf(":root"), css.indexOf("}", css.indexOf(":root")));
  for (const [nome, valor] of Object.entries(CORES_MAPA)) {
    assert.equal(raiz.match(new RegExp(`${nome}:\\s*(#[0-9a-f]{6})`))?.[1], valor, nome);
  }
});
