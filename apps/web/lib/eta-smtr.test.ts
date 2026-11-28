import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { type Db, gtfsHeadways, gtfsRoutes, gtfsShapes, posicoesAoVivo, smtrCatalogos, smtrFeeds } from "@repo/db";
import { montarRede } from "@repo/eta";
import { hashFormas } from "@repo/smtr";
import { prepararEtaSmtr } from "./eta-smtr";

test("live ETA only uses persisted readings from the validated catalogue and service", async () => {
  const pg = new PGlite();
  const allowlist = process.env.SMTR_ETA_LINHAS;
  process.env.SMTR_ETA_LINHAS = "onibus:r";
  try {
    const dir = new URL("../../../packages/db/migrations/", import.meta.url);
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      await pg.exec(readFileSync(new URL(file, dir), "utf8"));
    }
    const db = drizzle(pg) as unknown as Db;
    const T = Date.parse("2026-11-28T13:30:00Z");
    const versao = "a".repeat(64);
    const forma = { shapeId: "s", routeId: "r", linha: "111", directionId: 0, pontos: [
      [-43.2, -22.9, 0], [-43.19, -22.9, 1000],
    ] as [number, number, number][] };
    await db.insert(gtfsRoutes).values({ routeId: "r", shortName: "111", routeType: 3 });
    await db.insert(gtfsShapes).values({ ...forma, tripId: "t", comprimentoM: 1000 });
    await db.insert(gtfsHeadways).values({ shapeId: "s", dia: "sabado", inicioS: 0, fimS: 86400, headwayS: 600 });
    await db.insert(smtrCatalogos).values({ versao, formasHash: hashFormas([forma]), viagens: [] });
    await db.insert(smtrFeeds).values({
      modal: "onibus", estado: { versaoGtfs: versao, publicadoEm: T - 10_000, ultimoSucesso: T - 1000 },
    });
    const leitura = {
      idVeiculo: "smtr:onibus:1", modal: "onibus" as const, vinculo: "trip_id", versaoGtfs: versao,
      routeId: "r", shapeId: "s", sentido: "0", latitude: -22.9, longitude: -43.198, servico: "111",
      instante: new Date(T - 1000), registradoEm: new Date(T - 10_000), publicadoEm: new Date(T - 10_000),
    };
    await db.insert(posicoesAoVivo).values(leitura);
    const contexto = { fonte: "ao_vivo", gtfsVersao: versao, instante: T, revisao: 0 } as const;
    const rede = montarRede({
      shapes: [forma], paradas: [0, 500, 1000].map((distM, seq) => ({ shapeId: "s", stopId: "P" + seq, distM, seq })),
      tempos: [], velocidades: [], velocidadeRedeMps: 5,
    });
    const preparar = () => prepararEtaSmtr(db, contexto, ["s"], { dia: "sabado", minutosDoDia: 630 });
    assert.equal((await preparar())?.prever(rede, "P1", "embarque")[0]?.idVeiculo, leitura.idVeiculo);
    assert.deepEqual((await preparar())?.prever(rede, "P2", "embarque"), []);
    await db.insert(posicoesAoVivo).values({ ...leitura, vinculo: "fora_tracado", shapeId: null, registradoEm: new Date(T - 5000) });
    assert.deepEqual((await preparar())?.prever(rede, "P1", "embarque"), []);
  } finally {
    if (allowlist === undefined) delete process.env.SMTR_ETA_LINHAS;
    else process.env.SMTR_ETA_LINHAS = allowlist;
    await pg.close();
  }
});
