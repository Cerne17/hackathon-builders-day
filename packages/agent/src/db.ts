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
  relatos,
  sql,
  triagens,
} from "@repo/db";
import { resumirHistorico } from "./monitor/ferramentas";
import type { MemoriaLinha, MonitorDados, PosicaoReplay } from "./monitor/tipos";
import type { Rastro } from "./rastro";
import type { Evento, TriagemDados } from "./triagem/tipos";

const paraEvento = (e: typeof eventos.$inferSelect): Evento => ({
  ...e,
  detectadoEm: e.detectadoEm.toISOString(),
});

/** Production data source for the triage tools (Neon via Drizzle). */
export type EscopoDados = { fonte: "demonstracao" | "ao_vivo"; ate: number };
const escopoPadrao: EscopoDados = { fonte: "demonstracao", ate: Number.POSITIVE_INFINITY };
const teto = (escopo: EscopoDados, antesDe: string) => new Date(Math.min(escopo.ate, Date.parse(antesDe)));
export function dadosDoBanco(db: Db, escopo = escopoPadrao): TriagemDados {
  return {
    async buscarEvento(idEvento) {
      const [e] = await db.select().from(eventos).where(and(eq(eventos.idEvento, idEvento), eq(eventos.fonte, escopo.fonte), Number.isFinite(escopo.ate) ? lte(eventos.detectadoEm, new Date(escopo.ate)) : undefined)).limit(1);
      return e ? paraEvento(e) : null;
    },
    async eventosRecentesDaLinha(servico, antesDe, limite) {
      const rows = await db
        .select()
        .from(eventos)
        .where(and(eq(eventos.servico, servico), eq(eventos.fonte, escopo.fonte), lt(eventos.detectadoEm, teto(escopo, antesDe))))
        .orderBy(desc(eventos.detectadoEm))
        .limit(limite);
      return rows.map(paraEvento);
    },
    async relatosDePassageiros(servico, antesDe, limite) {
      const rows = await db
        .select({ tipo: relatos.tipo, stopId: relatos.stopId, instante: relatos.instante, texto: relatos.texto })
        .from(relatos)
        // Automated connection checks are marked TESTE-*: never evidence.
        .where(and(eq(relatos.servico, servico), eq(relatos.fonte, escopo.fonte), lt(relatos.instante, teto(escopo, antesDe)), sql`${relatos.servico} not like 'TESTE%'`))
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
        .where(and(eq(eventos.tipo, tipo), eq(eventos.fonte, escopo.fonte), Number.isFinite(escopo.ate) ? lte(eventos.detectadoEm, new Date(escopo.ate)) : undefined, escopo.fonte === "ao_vivo" ? lte(decisoes.decididoEm, new Date(escopo.ate)) : undefined))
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
export function dadosMonitorDoBanco(db: Db, escopo = escopoPadrao, lerPosicoes?: (filtro: { servico?: string; idVeiculo?: string }, desde: string, ate: string) => Promise<PosicaoReplay[]>): MonitorDados {
  if (escopo.fonte === "ao_vivo" && !lerPosicoes) throw new Error("Monitor ao vivo exige leitor de posições da mesma fonte");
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
  const posicoesDaLinha = (servico: string, desde: string, ate: string) =>
    lerPosicoes ? lerPosicoes({ servico }, desde, ate) : posicoes(eq(posicoesReplay.servico, servico), desde, ate);

  return {
    buscarEvento: dadosDoBanco(db, escopo).buscarEvento,
    posicoesDoVeiculo: (idVeiculo, desde, ate) => lerPosicoes ? lerPosicoes({ idVeiculo }, desde, ate) : posicoes(eq(posicoesReplay.idVeiculo, idVeiculo), desde, ate),
    posicoesDaLinha,
    async historicoDoTrecho(servico, shapeId, desde, ate) {
      const resumo = resumirHistorico(await posicoesDaLinha(servico, desde, ate), shapeId, desde, ate);
      return escopo.fonte === "ao_vivo" ? { ...resumo, fonte: "posicoes_ao_vivo" as const,
        observacao: "Janela recente da SMTR; não é referência histórica de normalidade." } : resumo;
    },
    async tracado(shapeId) {
      const [s] = await db
        .select({ pontos: gtfsShapes.pontos })
        .from(gtfsShapes)
        .where(eq(gtfsShapes.shapeId, shapeId))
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
        .where(and(eq(eventos.servico, servico), eq(eventos.fonte, escopo.fonte), lt(eventos.detectadoEm, teto(escopo, antesDe))))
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
export function rastroNoBanco(db: Db, contexto?: unknown): Rastro {
  const gravarPassos = async (runId: string, passos: Parameters<Rastro["falhar"]>[2]) => {
    if (passos.length) {
      await db.insert(agentSteps).values(passos.map((p) => ({ ...p, runId, payload: p.payload ?? null })));
    }
  };
  return {
    async iniciar(agent, model, input) {
      const [run] = await db.insert(agentRuns).values({ agent, model, input: contexto ? { consulta: input, contexto } : input }).returning({ id: agentRuns.id });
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
