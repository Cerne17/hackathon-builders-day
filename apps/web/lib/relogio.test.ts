import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import type { Db } from "@repo/db";
import { JANELA_SABADO_A } from "@repo/gps";
import { instanteDaConsulta, lerRelogio, relogioParaJson } from "./relogio";

const agora = Date.parse("2026-11-28T15:00:00Z");
const base = JANELA_SABADO_A.inicio + 15 * 60_000;

function banco(pausado: boolean, instanteBase = base) {
  const rows = [{ instanteBase: new Date(instanteBase), ancoraReal: new Date(agora - 10_000), velocidade: 5, pausado }];
  return { select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }) } as unknown as Db;
}

afterEach(() => mock.restoreAll());

test("passenger queries and clock display resolve the same running instant", async () => {
  mock.method(Date, "now", () => agora);
  const db = banco(false);
  const T = await instanteDaConsulta(db);
  assert.equal(T, base + 50_000);
  assert.equal(new Date(T).toISOString(), relogioParaJson(await lerRelogio(db)).instante);
});

test("pause and rewind use the stored shared instant, including the first minute", async () => {
  mock.method(Date, "now", () => agora);
  assert.equal(await instanteDaConsulta(banco(true)), base);
  assert.equal(await instanteDaConsulta(banco(true, JANELA_SABADO_A.inicio)), JANELA_SABADO_A.inicio);
});

test("running queries and display stop together at the end of the replay", async () => {
  mock.method(Date, "now", () => agora);
  const db = banco(false, JANELA_SABADO_A.fim - 1000);
  assert.equal(await instanteDaConsulta(db), JANELA_SABADO_A.fim);
  assert.equal(Date.parse(relogioParaJson(await lerRelogio(db)).instante), JANELA_SABADO_A.fim);
});

test("explicit historical queries need no clock or database and respect replay bounds", async () => {
  const semBanco = {} as Db;
  assert.equal(await instanteDaConsulta(semBanco, new Date(base).toISOString()), base);
  assert.equal(await instanteDaConsulta(semBanco, "2025-01-01T00:00:00Z"), JANELA_SABADO_A.inicio);
  assert.equal(await instanteDaConsulta(semBanco, "2027-01-01T00:00:00Z"), JANELA_SABADO_A.fim);
  await assert.rejects(instanteDaConsulta(semBanco, "inválido"), /Instante de consulta inválido/);
});
