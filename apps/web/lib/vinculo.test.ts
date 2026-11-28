import assert from "node:assert/strict";
import { test } from "node:test";
import type { TracadoGps } from "@repo/gps";
import { vincular } from "./vinculo";

// A straight shape along a meridian, about 220 m long.
const tracados = new Map<string, TracadoGps>([
  ["s1", { linha: "798", pontos: [[-43.2, -22.9, 0], [-43.2, -22.902, 222]] }],
]);
const base = { idVeiculo: "A1", servico: "798", shapeId: "s1", lat: -22.901, lon: -43.2 };

test("keeps the shape when the service matches and the vehicle is on the polyline", () => {
  const v = vincular(base, tracados);
  assert.equal(v.shapeId, "s1");
  assert.equal(v.vinculo, "ok");
  assert.equal(v.motivoVinculo, null);
});

test("refuses a vehicle far from its shape", () => {
  const v = vincular({ ...base, lon: -43.1 }, tracados);
  assert.deepEqual([v.shapeId, v.vinculo, v.motivoVinculo], [null, "recusado", "longe_do_tracado"]);
});

test("refuses a service that is not the shape's line", () => {
  const v = vincular({ ...base, servico: "456" }, tracados);
  assert.deepEqual([v.shapeId, v.vinculo, v.motivoVinculo], [null, "recusado", "servico_incompativel"]);
});

test("refuses a shape missing from the GTFS and marks vehicles without one", () => {
  assert.equal(vincular({ ...base, shapeId: "nao-existe" }, tracados).motivoVinculo, "fora_do_gtfs");
  assert.deepEqual(vincular({ ...base, shapeId: null }, tracados).vinculo, "sem_shape");
});

test("keeps the other fields", () => {
  assert.equal(vincular(base, tracados).idVeiculo, "A1");
});
