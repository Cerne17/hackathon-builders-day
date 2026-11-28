import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { type Db, decisoes, eq, eventos, posicoesAoVivo, triagens } from "@repo/db";
import { dadosMonitorDoBanco } from "@repo/agent";
import { coordenar, VIGENCIA_AVISO_AO_VIVO_MS } from "@repo/incidentes";
import { repositorioDoBanco } from "@repo/incidentes/db";
import { alertasPublicados } from "./passageiro";

test("an SMTR event uses its persisted history and becomes public only after approval", async () => {
  const pg = new PGlite();
  try {
    const dir = new URL("../../../packages/db/migrations/", import.meta.url);
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      await pg.exec(readFileSync(new URL(file, dir), "utf8"));
    }
    const db = drizzle(pg) as unknown as Db;
    const T = Date.parse("2026-11-28T13:30:00Z");
    const versao = "a".repeat(64);
    const idEvento = "live-event";
    const idVeiculo = "smtr:onibus:1";
    const ins = {
      idVeiculo, versaoGtfs: versao, modal: "onibus" as const, routeId: "r", servico: "111", vinculo: "trip_id",
      instante: new Date(T - 1000), registradoEm: new Date(T - 30_000), publicadoEm: new Date(T - 2000),
      latitude: -22.9, longitude: -43.2,
    };
    await db.insert(posicoesAoVivo).values([
      ins, { ...ins, idVeiculo: "outra-versao", versaoGtfs: "b".repeat(64) },
      { ...ins, idVeiculo: "futuro", instante: new Date(T + 1000) },
    ]);
    await db.insert(eventos).values({
      idEvento, idVeiculo, detectadoEm: new Date(T), tipo: "comboio", servico: "111", stopId: "P1",
      descricao: "Veículos próximos", confianca: 0.8, evidencia: "GPS", modeloDetector: "teste",
      fonte: "ao_vivo", modalSmtr: "onibus", routeIdSmtr: "r", gtfsVersao: versao,
    });
    const monitor = dadosMonitorDoBanco(db, "ao_vivo", { versao, modal: "onibus", routeId: "r" });
    const historico = await monitor.posicoesDaLinha("111", new Date(T - 60_000).toISOString(), new Date(T).toISOString());
    assert.deepEqual(historico.map((p) => p.idVeiculo), [idVeiculo]);

    const repo = repositorioDoBanco(db, "ao_vivo", versao);
    const rodada = await coordenar({
      repo, limiteTriagens: 1,
      async triar(id) {
        assert.equal(id, idEvento);
        await db.insert(triagens).values({
          idEvento: id, modeloTriagem: "roteirizado", confiancaTriagem: 0.8, recomendacao: "avisar",
          justificativa: "Comboio observado", textoSugerido: "Dois ônibus próximos nesta linha",
        });
      },
    });
    assert.equal(rodada.triados.length, 1);
    assert.equal((await coordenar({ repo })).criados.length, 0);
    const [triagem] = await db.select().from(triagens).where(eq(triagens.idEvento, idEvento));
    const consulta = { fonte: "ao_vivo", gtfsVersao: versao, T: T + 2000, servicos: ["111"], stopIds: ["P1"] } as const;
    const publicar = (instante = consulta.T, stopId = "P1") =>
      alertasPublicados(db, { ...consulta, T: instante, servicos: ["111"], stopIds: [stopId] });
    assert.deepEqual(await publicar(), []);
    await db.insert(decisoes).values({
      triagemId: triagem.id, decisaoHumana: "aceitou", operador: "Teste", decididoEm: new Date(T + 1000),
    });
    assert.deepEqual(await publicar(T), []);
    assert.deepEqual(await publicar(consulta.T, "P2"), []);
    assert.equal((await publicar()).length, 1);
    assert.deepEqual(await publicar(T + 1000 + VIGENCIA_AVISO_AO_VIVO_MS), []);
    await db.update(eventos).set({ avisoRetiradoEm: new Date(consulta.T) }).where(eq(eventos.idEvento, idEvento));
    assert.deepEqual(await publicar(), []);
  } finally {
    await pg.close();
  }
});
