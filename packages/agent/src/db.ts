import {
  type Db,
  agentRuns,
  agentSteps,
  and,
  decisoes,
  desc,
  eq,
  eventos,
  gte,
  gtfsShapes,
  lt,
  lte,
  posicoesReplay,
  posicoesAoVivo,
  relatos,
  sql,
  triagens,
} from "@repo/db";
import type { Fonte } from "@repo/shared";
import { resumirHistorico } from "./monitor/ferramentas";
import type { MemoriaLinha, MonitorDados, PosicaoReplay } from "./monitor/tipos";
import type { Rastro } from "./rastro";
import type { Evento, TriagemDados } from "./triagem/tipos";

const paraEvento = (e: typeof eventos.$inferSelect): Evento => ({
  ...e,
  detectadoEm: e.detectadoEm.toISOString(),
});

/**
 * Production data source for the triage tools (Neon via Drizzle). Every read
 * stays inside one data source (ADR 0010): a live triage never cites demo
 * events, reports or decisions, and the reverse.
 */
type ContextoMonitorSmtr = { versao: string; modal: "onibus" | "brt"; routeId: string };
const origemEvento = (fonte: Fonte, smtr?: ContextoMonitorSmtr) => and(
  eq(eventos.fonte, fonte),
  smtr ? eq(eventos.gtfsVersao, smtr.versao) : undefined,
  smtr ? eq(eventos.modalSmtr, smtr.modal) : undefined,
  smtr ? eq(eventos.routeIdSmtr, smtr.routeId) : undefined,
);

export function dadosDoBanco(db: Db, fonte: Fonte, smtr?: ContextoMonitorSmtr): TriagemDados {
  return {
    async buscarEvento(idEvento) {
      const [e] = await db
        .select()
        .from(eventos)
        .where(and(eq(eventos.idEvento, idEvento), origemEvento(fonte, smtr)))
        .limit(1);
      return e ? paraEvento(e) : null;
    },
    async eventosRecentesDaLinha(servico, antesDe, limite) {
      const rows = await db
        .select()
        .from(eventos)
        .where(and(origemEvento(fonte, smtr), eq(eventos.servico, servico), lt(eventos.detectadoEm, new Date(antesDe))))
        .orderBy(desc(eventos.detectadoEm))
        .limit(limite);
      return rows.map(paraEvento);
    },
    async relatosDePassageiros(servico, antesDe, limite) {
      // Live reports currently store the passenger-visible line only, without
      // the catalogue or modal required to match an SMTR incident.
      if (smtr) return [];
      const rows = await db
        .select({ tipo: relatos.tipo, stopId: relatos.stopId, instante: relatos.instante, texto: relatos.texto })
        .from(relatos)
        // Automated connection checks are marked TESTE-*: never evidence.
        .where(
          and(
            eq(relatos.fonte, fonte),
            eq(relatos.servico, servico),
            lt(relatos.instante, new Date(antesDe)),
            sql`${relatos.servico} not like 'TESTE%'`,
          ),
        )
        .orderBy(desc(relatos.instante))
        .limit(limite);
      return rows.map((r) => ({ ...r, instante: r.instante.toISOString() }));
    },
    async decisoesPassadas(tipo, limite) {
      return db
        .select({
          tipo: eventos.tipo,
          servico: eventos.servico,
          recomendacao: triagens.recomendacao,
          decisaoHumana: decisoes.decisaoHumana,
          textoFinal: decisoes.textoFinal,
        })
        .from(decisoes)
        .innerJoin(triagens, eq(decisoes.triagemId, triagens.id))
        .innerJoin(eventos, eq(triagens.idEvento, eventos.idEvento))
        .where(and(origemEvento(fonte, smtr), eq(eventos.tipo, tipo)))
        .orderBy(desc(decisoes.decididoEm))
        .limit(limite);
    },
  };
}

const paraPosicao = (p: typeof posicoesReplay.$inferSelect): PosicaoReplay => ({
  ...p,
  instante: p.instante.toISOString(),
  registradoEm: p.registradoEm.toISOString(),
});

/**
 * Production data source for the Line Monitor tools, over `posicoes_replay`
 * and past events. Every query is capped at the caller's upper bound, and
 * replay rows also at `registrado_em`, so nothing after the event leaks in.
 * Stretch normals come from the replay itself until GTFS tables exist (issue #9).
 */
export function dadosMonitorDoBanco(
  db: Db, fonte: Fonte, smtr?: ContextoMonitorSmtr,
): MonitorDados {
  const posicoes = async (filtro: ReturnType<typeof eq>, desde: string, ate: string) => {
    const rows = await db
      .select()
      .from(posicoesReplay)
      .where(
        and(
          filtro,
          gte(posicoesReplay.instante, new Date(desde)),
          lte(posicoesReplay.instante, new Date(ate)),
          lte(posicoesReplay.registradoEm, new Date(ate)),
        ),
      )
      .orderBy(posicoesReplay.instante, posicoesReplay.idVeiculo);
    return rows.map(paraPosicao);
  };
  const posicoesVivas = async (filtro: ReturnType<typeof eq>, desde: string, ate: string) => {
    if (!smtr) return [];
    const rows = await db.select().from(posicoesAoVivo).where(and(
      filtro, eq(posicoesAoVivo.versaoGtfs, smtr.versao), eq(posicoesAoVivo.modal, smtr.modal),
      eq(posicoesAoVivo.routeId, smtr.routeId), gte(posicoesAoVivo.instante, new Date(desde)),
      lte(posicoesAoVivo.instante, new Date(ate)), lte(posicoesAoVivo.registradoEm, new Date(ate)),
    )).orderBy(posicoesAoVivo.instante, posicoesAoVivo.idVeiculo);
    return rows.map((p) => ({
      ...p, instante: p.instante.toISOString(), registradoEm: p.registradoEm.toISOString(),
      idadeS: Math.max(0, Math.floor((p.instante.getTime() - p.registradoEm.getTime()) / 1000)),
    }));
  };
  const posicoesDaLinha = (servico: string, desde: string, ate: string) => fonte === "ao_vivo"
    ? posicoesVivas(eq(posicoesAoVivo.servico, servico), desde, ate)
    : posicoes(eq(posicoesReplay.servico, servico), desde, ate);

  return {
    buscarEvento: dadosDoBanco(db, fonte, smtr).buscarEvento,
    posicoesDoVeiculo: (idVeiculo, desde, ate) => fonte === "ao_vivo"
      ? posicoesVivas(eq(posicoesAoVivo.idVeiculo, idVeiculo), desde, ate)
      : posicoes(eq(posicoesReplay.idVeiculo, idVeiculo), desde, ate),
    posicoesDaLinha,
    async historicoDoTrecho(servico, shapeId, desde, ate) {
      const resumo = resumirHistorico(await posicoesDaLinha(servico, desde, ate), shapeId, desde, ate);
      return fonte === "ao_vivo" ? { ...resumo, fonte: "posicoes_ao_vivo" as const } : resumo;
    },
    async tracado(shapeId) {
      const [s] = await db
        .select({ pontos: gtfsShapes.pontos })
        .from(gtfsShapes)
        .where(and(eq(gtfsShapes.shapeId, shapeId), smtr ? eq(gtfsShapes.routeId, smtr.routeId) : undefined))
        .limit(1);
      return s ? s.pontos.map(([lon, lat]) => [lon, lat] as [number, number]) : null;
    },
    async memoriaDaLinha(servico, antesDe, limite) {
      // Left joins: an event may have no triage yet, a triage no decision yet.
      // Bounded by the earlier event's detectado_em (simulated time);
      // avaliado_em / decidido_em are wall-clock and are not returned.
      const rows = await db
        .select({
          idEvento: eventos.idEvento,
          detectadoEm: eventos.detectadoEm,
          tipo: eventos.tipo,
          idVeiculo: eventos.idVeiculo,
          stopId: eventos.stopId,
          descricao: eventos.descricao,
          confianca: eventos.confianca,
          recomendacao: triagens.recomendacao,
          confiancaTriagem: triagens.confiancaTriagem,
          decisaoHumana: decisoes.decisaoHumana,
        })
        .from(eventos)
        .leftJoin(triagens, eq(triagens.idEvento, eventos.idEvento))
        .leftJoin(decisoes, eq(decisoes.triagemId, triagens.id))
        .where(and(origemEvento(fonte, smtr), eq(eventos.servico, servico), lt(eventos.detectadoEm, new Date(antesDe))))
        .orderBy(desc(eventos.detectadoEm), desc(triagens.avaliadoEm), desc(decisoes.decididoEm))
        .limit(limite * 4);
      // Keep the latest triage and decision per event.
      const porEvento = new Map<string, MemoriaLinha>();
      for (const r of rows) {
        if (!porEvento.has(r.idEvento)) porEvento.set(r.idEvento, { ...r, detectadoEm: r.detectadoEm.toISOString() });
      }
      return [...porEvento.values()].slice(0, limite);
    },
  };
}

/** Production trace: one `agent_runs` row per run, one `agent_steps` row per step. */
export function rastroNoBanco(db: Db): Rastro {
  const gravarPassos = async (runId: string, passos: Parameters<Rastro["falhar"]>[2]) => {
    if (passos.length) {
      await db.insert(agentSteps).values(passos.map((p) => ({ ...p, runId, payload: p.payload ?? null })));
    }
  };
  return {
    async iniciar(agent, model, input) {
      const [run] = await db.insert(agentRuns).values({ agent, model, input }).returning({ id: agentRuns.id });
      return run.id;
    },
    async concluir(runId, { output, passos, inputTokens, outputTokens }) {
      await gravarPassos(runId, passos);
      await db
        .update(agentRuns)
        .set({ status: "succeeded", output, inputTokens, outputTokens, finishedAt: new Date() })
        .where(eq(agentRuns.id, runId));
    },
    async falhar(runId, erro, passos) {
      await gravarPassos(runId, passos);
      await db
        .update(agentRuns)
        .set({ status: "failed", error: erro, finishedAt: new Date() })
        .where(eq(agentRuns.id, runId));
    },
  };
}
