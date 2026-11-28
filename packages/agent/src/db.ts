import {
  type Db,
  agentRuns,
  agentSteps,
  and,
  decisoes,
  desc,
  eq,
  eventos,
  lt,
  triagens,
} from "@repo/db";
import type { Rastro } from "./rastro";
import type { Evento, TriagemDados } from "./triagem/tipos";

const paraEvento = (e: typeof eventos.$inferSelect): Evento => ({
  ...e,
  detectadoEm: e.detectadoEm.toISOString(),
});

/** Production data source for the triage tools (Neon via Drizzle). */
export function dadosDoBanco(db: Db): TriagemDados {
  return {
    async buscarEvento(idEvento) {
      const [e] = await db.select().from(eventos).where(eq(eventos.idEvento, idEvento)).limit(1);
      return e ? paraEvento(e) : null;
    },
    async eventosRecentesDaLinha(servico, antesDe, limite) {
      const rows = await db
        .select()
        .from(eventos)
        .where(and(eq(eventos.servico, servico), lt(eventos.detectadoEm, new Date(antesDe))))
        .orderBy(desc(eventos.detectadoEm))
        .limit(limite);
      return rows.map(paraEvento);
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
        .where(eq(eventos.tipo, tipo))
        .orderBy(desc(decisoes.decididoEm))
        .limit(limite);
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
