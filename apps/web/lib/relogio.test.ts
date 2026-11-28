import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import type { Db } from "@repo/db";
import { type Janela, JANELA_PADRAO } from "@repo/gps";
import { esquecerJanela, instanteDaConsulta, janelaDoReplay, lerRelogio, relogioParaJson } from "./relogio";

const agora = Date.parse("2026-11-28T15:00:00Z");
const JANELA_SABADO_A = JANELA_PADRAO;
const base = JANELA_SABADO_A.inicio + 15 * 60_000;

/**
 * Fake database: the replay window comes from the first and last snapshot
 * (`select({primeiro, ultimo}).from(...)`), the clock from its single row.
 */
function banco(pausado: boolean, instanteBase = base, janela: Janela = JANELA_SABADO_A) {
  const rows = [{ instanteBase: new Date(instanteBase), ancoraReal: new Date(agora - 10_000), velocidade: 5, pausado }];
  const extremos = [{ primeiro: new Date(janela.inicio + 60_000), ultimo: new Date(janela.fim) }];
  return {
    select: (campos?: object) =>
      campos ? { from: async () => extremos } : { from: () => ({ where: () => ({ limit: async () => rows }) }) },
  } as unknown as Db;
}

afterEach(() => {
  mock.restoreAll();
  esquecerJanela();
});

test("passenger queries and clock display resolve the same running instant", async () => {
  mock.method(Date, "now", () => agora);
  const db = banco(false);
  const T = await instanteDaConsulta(db);
  assert.equal(T, base + 50_000);
  assert.equal(new Date(T).toISOString(), relogioParaJson(await lerRelogio(db, JANELA_SABADO_A), JANELA_SABADO_A).instante);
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
  assert.equal(Date.parse(relogioParaJson(await lerRelogio(db, JANELA_SABADO_A), JANELA_SABADO_A).instante), JANELA_SABADO_A.fim);
});

test("explicit historical queries need no clock and respect replay bounds", async () => {
  const semBanco = banco(true);
  assert.equal(await instanteDaConsulta(semBanco, new Date(base).toISOString()), base);
  assert.equal(await instanteDaConsulta(semBanco, "2025-01-01T00:00:00Z"), JANELA_SABADO_A.inicio);
  assert.equal(await instanteDaConsulta(semBanco, "2027-01-01T00:00:00Z"), JANELA_SABADO_A.fim);
  await assert.rejects(instanteDaConsulta(semBanco, "inválido"), /Instante de consulta inválido/);
});

test("the window follows the loaded data: a Tuesday evening works like the Saturday", async () => {
  mock.method(Date, "now", () => agora);
  const terca: Janela = { inicio: Date.parse("2026-03-10T21:00:00Z"), fim: Date.parse("2026-03-10T23:00:00Z") };
  const db = banco(true, terca.inicio + 45 * 60_000, terca);
  assert.deepEqual(await janelaDoReplay(db), terca);
  assert.equal(await instanteDaConsulta(db), terca.inicio + 45 * 60_000);
  assert.equal(await instanteDaConsulta(db, "2026-01-03T13:30:00Z"), terca.inicio);
});

test("with no replay loaded yet, the window falls back to the main case", async () => {
  const vazio = { select: () => ({ from: async () => [{ primeiro: null, ultimo: null }] }) } as unknown as Db;
  assert.deepEqual(await janelaDoReplay(vazio), JANELA_PADRAO);
});
