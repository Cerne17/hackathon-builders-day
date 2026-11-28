import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { mock, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { type Db, posicoesAoVivo, smtrFeeds } from "@repo/db";
import type { Snapshot } from "@repo/smtr";
import { frotaAoVivo } from "./ao-vivo";
import { repositorioColeta, estadoInicial } from "./coleta-smtr";
import { posicoesAoVivoNoInstante } from "./posicoes-ao-vivo";

test("migrations, fenced collection, retention and cached public API in PostgreSQL", async () => {
  const pg = new PGlite();
  try {
    const dir = new URL("../../../packages/db/migrations/", import.meta.url);
    for (const file of readdirSync(dir).filter(f => f.endsWith(".sql")).sort()) {
      for (const statement of readFileSync(new URL(file, dir), "utf8").split("--> statement-breakpoint")) {
        if (statement.trim()) await pg.exec(statement);
      }
    }
    const db = drizzle(pg) as unknown as Db, T = Date.now(), versaoGtfs = "v1";
    const repo = repositorioColeta(db, versaoGtfs);
    const a = await repo.reivindicar("onibus", T, T + 25_000);
    assert.ok(a);
    // A second instance has the same distributed lock, not its own in-memory flag.
    assert.equal(await repositorioColeta(db, versaoGtfs).reivindicar("onibus", T, T + 25_000), null);
    const snapshot: Snapshot = { modal: "onibus", publicadoEm: T - 10_000, recebidoEm: T, versaoGtfs,
      descartes: {}, posicoes: [{ idVeiculo: "smtr:onibus:1", idOriginal: "1", modal: "onibus", servico: "010", sentido: "0",
        lat: -22.9, lon: -43.2, velocidade: 20, shapeId: "s", registradoEm: T - 10_000, recebidoEm: T,
        publicadoEm: T - 10_000, versaoGtfs, vinculo: "trip_id", routeId: "r", tripId: "t", directionId: 0 }] };
    const estado = { ...estadoInicial("onibus"), versaoGtfs, publicadoEm: snapshot.publicadoEm, proximaTentativa: T + 30_000 };
    assert.equal(await repo.concluir("onibus", "00000000-0000-0000-0000-000000000000", estado, snapshot, T - 1_800_000), false);
    assert.equal((await db.select().from(posicoesAoVivo)).length, 0);
    assert.equal(await repo.concluir("onibus", a.token, estado, snapshot, T - 1_800_000), true);
    assert.equal(await repo.concluir("onibus", a.token, estado, snapshot, T), false);
    const p = (await db.select().from(posicoesAoVivo))[0];
    await db.insert(posicoesAoVivo).values([
      { ...p, idVeiculo: "futuro", instante: new Date(T + 1000) },
      { ...p, idVeiculo: "versao-antiga", versaoGtfs: "v0" },
      { ...p, idVeiculo: "expirado", instante: new Date(T - 1_900_000), registradoEm: new Date(T - 1_900_000) },
    ]);
    const live = await posicoesAoVivoNoInstante(db, versaoGtfs, T);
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
    await db.update(smtrFeeds).set({ proximaTentativa: new Date(0) });
    const b = await repositorioColeta(db, versaoGtfs).reivindicar("onibus", T, T + 25_000);
    assert.ok(b);
    assert.ok(b.ultimas?.some(p => p.idVeiculo === "smtr:onibus:1"));
    assert.equal(await repo.concluir("onibus", b.token, estado, snapshot, T - 1_800_000), true);
    const salvas = await db.select().from(posicoesAoVivo);
    assert.equal(salvas.some(p => p.idVeiculo === "expirado"), false);
    assert.equal(salvas.filter(p => p.idVeiculo === "smtr:onibus:1").length, 1);
  } finally { await pg.close(); }
});
