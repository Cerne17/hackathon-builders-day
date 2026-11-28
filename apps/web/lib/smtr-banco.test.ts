import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { mock, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { type Db, decisoes, triagens, eventos, posicoesAoVivo, posicoesReplay, relatos, smtrFeeds, sql } from "@repo/db";
import { dadosDoBanco } from "@repo/agent";
import { repositorioColeta, estadoInicial } from "./coleta-smtr";
import { frotaAoVivo } from "./ao-vivo";
import { alertasPublicados } from "./passageiro";
import { leituraPosicoes } from "./posicoes";
import { contextoDaConsulta, validarContexto } from "./relogio";
import type { Snapshot } from "@repo/smtr";

test("migrations, fenced collection and source/time isolation in PostgreSQL", async () => {
  const pg = new PGlite();
  try {
    const dir = new URL("../../../packages/db/migrations/", import.meta.url);
    for (const file of readdirSync(dir).filter(f => f.endsWith(".sql")).sort()) {
      for (const statement of readFileSync(new URL(file, dir), "utf8").split("--> statement-breakpoint")) {
        if (statement.trim()) await pg.exec(statement);
      }
    }
    const db = drizzle(pg) as unknown as Db;
    const T = Date.now(), versaoGtfs = "v1";
    const contexto = { fonte: "ao_vivo" as const, instante: T, versaoGtfs, revisao: 3 };
    const repo = repositorioColeta(db, versaoGtfs);
    const a = await repo.reivindicar("onibus", T, T + 25_000);
    assert.ok(a);
    assert.equal(await repo.reivindicar("onibus", T, T + 25_000), null);
    const snapshot: Snapshot = { modal: "onibus", publicadoEm: T - 10_000, recebidoEm: T, versaoGtfs,
      descartes: {}, posicoes: [{ idVeiculo: "smtr:onibus:1", idOriginal: "1", modal: "onibus", servico: "010", sentido: "0",
        lat: -22.9, lon: -43.2, velocidade: 20, shapeId: "s", registradoEm: T - 10_000, recebidoEm: T,
        publicadoEm: T - 10_000, versaoGtfs, vinculo: "trip_id", routeId: "r", tripId: "t", directionId: 0 }] };
    const estado = { ...estadoInicial("onibus"), versaoGtfs, publicadoEm: snapshot.publicadoEm, proximaTentativa: T + 30_000 };
    assert.equal(await repo.concluir("onibus", "00000000-0000-0000-0000-000000000000", estado, snapshot, T - 1_800_000), false);
    assert.equal((await db.select().from(posicoesAoVivo)).length, 0);
    assert.equal(await repo.concluir("onibus", a.token, estado, snapshot, T - 1_800_000), true);
    assert.equal((await db.select().from(posicoesAoVivo)).length, 1);
    assert.equal(await repo.concluir("onibus", a.token, estado, snapshot, T), false);
    // Future observations, another catalog and replay rows must never leak into live reads.
    const p = (await db.select().from(posicoesAoVivo))[0];
    await db.insert(posicoesAoVivo).values([
      { ...p, idVeiculo: "futuro", instante: new Date(T + 1000) },
      { ...p, idVeiculo: "versao-antiga", versaoGtfs: "v0" },
      { ...p, idVeiculo: "expirado", instante: new Date(T - 1_900_000), registradoEm: new Date(T - 1_900_000) },
    ]);
    await db.insert(posicoesReplay).values({ instante: new Date(Math.floor(T / 60_000) * 60_000), idVeiculo: "demo", servico: "010",
      shapeId: "s", latitude: -22.9, longitude: -43.2, registradoEm: new Date(T - 5000), idadeS: 5 });
    const live = await leituraPosicoes(db).frota(contexto);
    assert.deepEqual(live.map(p => p.idVeiculo), ["smtr:onibus:1"]);
    assert.equal(live[0].idadeS, 10);
    const anteriorVersao = process.env.SMTR_GTFS_VERSION;
    process.env.SMTR_GTFS_VERSION = versaoGtfs;
    const externo = mock.method(globalThis, "fetch", async () => { throw new Error("Telas não coletam feeds"); });
    try {
      const publica = await frotaAoVivo(db, ["onibus"], () => T);
      assert.equal(publica.veiculos.length, 1);
      assert.equal(publica.veiculos[0].routeId, "r");
      assert.equal(publica.fontes[0].estado, "atual");
      assert.equal(externo.mock.callCount(), 0);
    } finally {
      externo.mock.restore();
      if (anteriorVersao === undefined) delete process.env.SMTR_GTFS_VERSION;
      else process.env.SMTR_GTFS_VERSION = anteriorVersao;
    }
    const demo = await leituraPosicoes(db).frota({ ...contexto, fonte: "demonstracao" });
    assert.deepEqual(demo.map(p => p.idVeiculo), ["demo"]);
    assert.deepEqual(await leituraPosicoes(db).trilhas(contexto, T - 10_000, "todos", { servico: "483" }), []);
    const base = { detectadoEm: new Date(T - 1000), tipo: "atraso" as const, servico: "010", descricao: "x", evidencia: "x", confianca: 0.8, modeloDetector: "teste" };
    await db.insert(eventos).values([{ ...base, idEvento: "demo" }, { ...base, idEvento: "live", fonte: "ao_vivo" }, { ...base, idEvento: "futuro", fonte: "ao_vivo", detectadoEm: new Date(T + 1000) }]);
    await db.insert(relatos).values([{ tipo: "atraso", servico: "010", instante: new Date(T - 1000) }, { tipo: "atraso", servico: "010", instante: new Date(T - 1000), fonte: "ao_vivo" }]);
    const dados = dadosDoBanco(db, { fonte: "ao_vivo", ate: T });
    assert.equal(await dados.buscarEvento("demo"), null);
    assert.equal(await dados.buscarEvento("futuro"), null);
    assert.equal((await dados.buscarEvento("live"))?.idEvento, "live");
    assert.equal((await dados.relatosDePassageiros("010", new Date(T + 5000).toISOString(), 10)).length, 1);
    assert.equal(validarContexto(new Request("https://exemplo.test", { headers: { "x-contexto-operacao": "demonstracao:evento:2" } }), contexto)?.status, 409);
    assert.equal(validarContexto(new Request("https://exemplo.test", { headers: { "x-contexto-operacao": "ao_vivo:v1:3" } }), contexto), null);
    const [triagemLive, triagemDemo] = await db.insert(triagens).values(["live", "demo"].map(idEvento => ({
      idEvento, modeloTriagem: "mock", confiancaTriagem: 0.8, recomendacao: "avisar" as const,
      textoSugerido: "Alerta de teste com aprovação humana", justificativa: "teste",
    }))).returning();
    const [publicada] = await db.insert(decisoes).values([
      { triagemId: triagemLive.id, decisaoHumana: "aceitou", operador: "teste", decididoEm: new Date(T), vigenciaInicio: new Date(T), vigenciaFim: new Date(T + 1000) },
      { triagemId: triagemDemo.id, decisaoHumana: "aceitou", operador: "teste", decididoEm: new Date(T) },
    ]).returning();
    assert.equal((await alertasPublicados(db, { fonte: "ao_vivo", T: T - 1 })).length, 0);
    assert.equal((await alertasPublicados(db, { fonte: "ao_vivo", T })).length, 1);
    assert.equal((await alertasPublicados(db, { fonte: "ao_vivo", T: T + 1000 })).length, 0);
    assert.equal((await alertasPublicados(db, { fonte: "demonstracao", T })).length, 1);
    await db.execute(sql`update decisoes set retirado_em = now() where id = ${publicada.id}`);
    assert.equal((await alertasPublicados(db, { fonte: "ao_vivo", T })).length, 0);
    // Retention is committed with the next checkpoint; duplicate observations stay unique.
    await db.update(smtrFeeds).set({ proximaTentativa: new Date(0) });
    const b = await repo.reivindicar("onibus", T, T + 25_000);
    assert.ok(b);
    assert.equal(await repo.concluir("onibus", b.token, estado, snapshot, T - 1_800_000), true);
    assert.equal((await db.select().from(posicoesAoVivo)).some(p => p.idVeiculo === "expirado"), false);
    assert.equal((await db.select().from(posicoesAoVivo)).filter(p => p.idVeiculo === "smtr:onibus:1").length, 1);
    await db.execute(sql`insert into relogio_simulado (id, instante_base, ancora_real, velocidade, pausado, fonte, versao_gtfs, revisao) values (1, now(), now(), 60, true, 'ao_vivo', 'v1', 3)`);
    assert.deepEqual(await contextoDaConsulta(db, undefined, T), contexto);
    await assert.rejects(contextoDaConsulta(db, "2026-01-03T13:00:00Z", T), /histórica/);
  } finally { await pg.close(); }
});
