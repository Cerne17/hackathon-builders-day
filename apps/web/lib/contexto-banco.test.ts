import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { type Db, posicoesAoVivo, posicoesReplay } from "@repo/db";
import { chaveContexto } from "@repo/shared";
import { JANELA_PADRAO } from "@repo/gps";
import { gravarRelogio, lerRelogio, trocarFonte, validarContexto } from "./relogio";
import { leituraPosicoes } from "./posicoes";

test("source round trip rejects stale writes; readers isolate source, version and future", async () => {
  const pg = new PGlite();
  try {
    const dir = new URL("../../../packages/db/migrations/", import.meta.url);
    for (const f of readdirSync(dir).filter(f => f.endsWith(".sql")).sort())
      for (const s of readFileSync(new URL(f, dir), "utf8").split("--> statement-breakpoint"))
        if (s.trim()) await pg.exec(s);
    const db = drizzle(pg) as unknown as Db, T = Date.now();
    const e = await lerRelogio(db, () => JANELA_PADRAO);
    assert.equal(await gravarRelogio(db, e, e), true);
    const live = trocarFonte(e, "ao_vivo", JANELA_PADRAO, T);
    assert.deepEqual((await Promise.all([gravarRelogio(db, live, e), gravarRelogio(db, live, e)])).sort(), [false, true]);
    const volta = trocarFonte(live, "demonstracao", JANELA_PADRAO, T + 1000);
    assert.equal(await gravarRelogio(db, volta, live), true);
    assert.equal(await gravarRelogio(db, e, e), false);
    const antigo = { fonte: "demonstracao" as const, gtfsVersao: null, instante: T, revisao: 1 };
    const atual = { ...antigo, revisao: 3 };
    assert.equal(validarContexto(new Request("https://test", { headers: { "x-contexto-operacao": chaveContexto(antigo) } }), atual)?.status, 409);
    const p = { instante: new Date(T), idVeiculo: "smtr:onibus:1", servico: "010", sentido: "0", shapeId: "s", latitude: -22.9,
      longitude: -43.2, registradoEm: new Date(T - 5000), publicadoEm: new Date(T), versaoGtfs: "v1", modal: "onibus" as const, vinculo: "trip_id" };
    await db.insert(posicoesAoVivo).values([p, { ...p, idVeiculo: "outra-versao", versaoGtfs: "v0" }, { ...p, idVeiculo: "futuro", instante: new Date(T + 1000) }]);
    await db.insert(posicoesReplay).values({ instante: new Date(Math.floor(T / 60000) * 60000), idVeiculo: "demo", latitude: -22.9, longitude: -43.2, registradoEm: new Date(T - 5000), idadeS: 5 });
    const c = { ...atual, fonte: "ao_vivo" as const, gtfsVersao: "v1" };
    assert.deepEqual((await leituraPosicoes(db).frota(c)).map(p => p.idVeiculo), ["smtr:onibus:1"]);
    assert.deepEqual((await leituraPosicoes(db).frota(atual)).map(p => p.idVeiculo), ["demo"]);
    assert.deepEqual(await leituraPosicoes(db).trilhas(c, T - 60000, "todos", { servico: "483" }), []);
    assert.equal((await leituraPosicoes(db).frota(c))[0].idadeS, 5);
  } finally { await pg.close(); }
});
