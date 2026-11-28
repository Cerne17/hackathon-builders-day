import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import type { Db } from "@repo/db";
import { type Janela, JANELA_PADRAO } from "@repo/gps";
import type { Fonte } from "@repo/shared";
import { contextoDaConsulta, esquecerJanela, janelaDoReplay, lerRelogio, relogioParaJson, trocarFonte } from "./relogio";

const instanteDaConsulta = async (db: Db, t?: string) => (await contextoDaConsulta(db, t)).instante;

const agora = Date.parse("2026-11-28T15:00:00Z");
const JANELA_SABADO_A = JANELA_PADRAO;
const base = JANELA_SABADO_A.inicio + 15 * 60_000;

/**
 * Fake database: the replay window comes from the first and last snapshot
 * (`select({primeiro, ultimo}).from(...)`), the clock from its single row.
 */
function banco(pausado: boolean, instanteBase = base, janela: Janela = JANELA_SABADO_A, fonte: Fonte = "demonstracao") {
  const rows = [{ fonte, instanteBase: new Date(instanteBase), ancoraReal: new Date(agora - 10_000), velocidade: 5, pausado }];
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
  assert.equal(new Date(T).toISOString(), relogioParaJson(await lerRelogio(db, () => JANELA_SABADO_A), JANELA_SABADO_A).instante);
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
  assert.equal(Date.parse(relogioParaJson(await lerRelogio(db, () => JANELA_SABADO_A), JANELA_SABADO_A).instante), JANELA_SABADO_A.fim);
});

test("explicit historical queries ignore the running clock and respect replay bounds", async () => {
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

test("the demo context names its source and keeps the January clamp", async () => {
  mock.method(Date, "now", () => agora);
  assert.deepEqual(await contextoDaConsulta(banco(true)), { fonte: "demonstracao", instante: base, gtfsVersao: null, revisao: 1 });
});

test("live uses current UTC with no replay clamp and never looks ahead", async () => {
  const db = banco(false, base, JANELA_SABADO_A, "ao_vivo");
  assert.deepEqual(await contextoDaConsulta(db, undefined, agora), { fonte: "ao_vivo", instante: agora, gtfsVersao: null, revisao: 1 });
  const antes = agora - 5 * 60_000;
  assert.equal((await contextoDaConsulta(db, new Date(antes).toISOString(), agora)).instante, antes);
  assert.equal((await contextoDaConsulta(db, "2027-01-01T00:00:00Z", agora)).instante, agora);
  await assert.rejects(contextoDaConsulta(db, "inválido", agora), /Instante de consulta inválido/);
});

test("live does not read the replay window: a failing replay table cannot leak in", async () => {
  const rows = [{ fonte: "ao_vivo", instanteBase: new Date(base), ancoraReal: new Date(agora), velocidade: 1, pausado: true }];
  const db = {
    select: (campos?: object) =>
      campos
        ? { from: async () => assert.fail("live must not read posicoes_replay") }
        : { from: () => ({ where: () => ({ limit: async () => rows }) }) },
  } as unknown as Db;
  assert.equal((await contextoDaConsulta(db, undefined, agora)).instante, agora);
});

test("the clock JSON shows live time while live", () => {
  const e = { fonte: "ao_vivo" as const, instanteBase: base, ancoraReal: agora - 10_000, velocidade: 5, pausado: true };
  const j = relogioParaJson(e, JANELA_SABADO_A, agora);
  assert.deepEqual([j.fonte, j.instante, j.velocidade, j.pausado], ["ao_vivo", new Date(agora).toISOString(), 1, false]);
});

test("switching to live pauses the demo where it was, and coming back resumes there", () => {
  const demo = { fonte: "demonstracao" as const, instanteBase: base, ancoraReal: agora - 10_000, velocidade: 5, pausado: false };
  const aoVivo = trocarFonte(demo, "ao_vivo", JANELA_SABADO_A, agora);
  assert.deepEqual(aoVivo, { ...demo, fonte: "ao_vivo", revisao: 2, instanteBase: base + 50_000, ancoraReal: agora, pausado: true });
  const volta = trocarFonte(aoVivo, "demonstracao", JANELA_SABADO_A, agora + 3_600_000);
  assert.equal(volta.fonte, "demonstracao");
  assert.equal(relogioParaJson(volta, JANELA_SABADO_A, agora + 3_600_000).instante, new Date(base + 50_000).toISOString());
  assert.equal(trocarFonte(demo, "demonstracao", JANELA_SABADO_A, agora), demo);
});
