import assert from "node:assert/strict";
import { test } from "node:test";
import { type Coord, distanciaM, indexarTracados, planejarMovimento, prepararTracado } from "./trajeto-onibus";

// An L-shaped street near Rio: ~1 km east, then ~1 km north.
const canto: Coord = [-43.2, -22.91];
const leste: Coord = [-43.2 + 0.00976, -22.91];
const norte: Coord = [-43.2 + 0.00976, -22.91 + 0.009];
const L = prepararTracado([canto, leste, norte]);

test("follows the shape around a corner instead of cutting the block", () => {
  const de: Coord = [-43.2 + 0.005, -22.91];
  const para: Coord = [-43.2 + 0.00976, -22.91 + 0.004];
  const mover = planejarMovimento(de, para, [L])!;
  assert.ok(mover);
  assert.deepEqual(mover(0), de);
  assert.ok(distanciaM(mover(1), para) < 1);
  // Halfway in distance (~500 + 445 m) it is at the corner, not in the middle of the block.
  assert.ok(distanciaM(mover(0.53), leste) < 30, `meio em ${mover(0.53)}`);
});

test("on a loop, the next reading is matched ahead, not on the earlier pass", () => {
  // Out and back on the same street: the point near the start must be read as the return.
  const ida = prepararTracado([canto, leste, canto]);
  const de: Coord = [-43.2 + 0.008, -22.91];
  const para: Coord = [-43.2 + 0.006, -22.91];
  const mover = planejarMovimento(de, para, [ida])!;
  // ~820 m → far end (~1000 m) → back to ~615 m: the far end is about a third of the way.
  assert.ok(distanciaM(mover(1 / 3), leste) < 15);
});

test("short moves off the shape glide straight; long ones jump", () => {
  const de: Coord = [-43.18, -22.95];
  assert.ok(planejarMovimento(de, [-43.18 + 0.001, -22.95], [L]));
  assert.equal(planejarMovimento(de, [-43.18 + 0.01, -22.95], [L]), null);
  assert.equal(planejarMovimento(de, [-43.18 + 0.01, -22.95]), null);
});

test("a reading far behind on the shape is not followed backwards", () => {
  const de: Coord = [-43.2 + 0.009, -22.91];
  const para: Coord = [-43.2 + 0.001, -22.91];
  assert.equal(planejarMovimento(de, para, [L]), null);
});

test("without the bus's own shape, another line on the same street draws the path", () => {
  const de: Coord = [-43.2 + 0.005, -22.91];
  const para: Coord = [-43.2 + 0.00976, -22.91 + 0.004];
  const longe = prepararTracado([[-43.3, -22.99], [-43.29, -22.99]]);
  const indice = indexarTracados([longe, L]);
  const candidatos = indice.entre(de, para);
  assert.deepEqual(candidatos, [L]);
  // Own shape stale (far away): falls through to the street's shape and turns the corner.
  const mover = planejarMovimento(de, para, [longe, ...candidatos])!;
  assert.ok(distanciaM(mover(0.53), leste) < 30);
});
