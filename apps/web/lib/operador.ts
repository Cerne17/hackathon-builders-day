/**
 * Server-side data for the operator panel (#24): the prioritized queue, the
 * agent steps behind each triage and the AI × human agreement.
 */
import { type Db, agentSteps, asc, decisoes, desc, eq, inArray, triagens } from "@repo/db";
import { concordancia, filaNoInstante } from "@repo/incidentes";
import { type IncidenteDaFila, filaDeIncidentes } from "@repo/incidentes/db";

export type Passo = { runId: string; stepIndex: number; kind: string; toolName: string | null; resumo: string };

export type CartaoIncidente = IncidenteDaFila & { passos: Passo[] };

/** Short, readable summary of a step payload for the card (full payload stays in the trace). */
function resumir(payload: unknown): string {
  const s = typeof payload === "string" ? payload : JSON.stringify(payload);
  return s.length > 160 ? `${s.slice(0, 157)}…` : s;
}

/**
 * The operator panel at simulated instant T: only incidents and events
 * detected up to T (availability rule, #56), highest priority first.
 */
export async function painelDoOperador(db: Db, T: number) {
  // The whole replay's incidents fit in one query; the clock filter is in code.
  const fila = filaNoInstante(await filaDeIncidentes(db, 500), T).slice(0, 60);
  const runIds = fila.map((i) => i.triagem?.runId).filter((x): x is string => !!x);

  const [passos, pares] = await Promise.all([
    runIds.length
      ? db
          .select({
            runId: agentSteps.runId,
            stepIndex: agentSteps.stepIndex,
            kind: agentSteps.kind,
            toolName: agentSteps.toolName,
            payload: agentSteps.payload,
          })
          .from(agentSteps)
          .where(inArray(agentSteps.runId, runIds))
          .orderBy(asc(agentSteps.runId), asc(agentSteps.stepIndex))
      : Promise.resolve([]),
    // Latest decision of every triage, for the agreement rate.
    db
      .selectDistinctOn([decisoes.triagemId], {
        recomendacao: triagens.recomendacao,
        decisao: decisoes.decisaoHumana,
      })
      .from(decisoes)
      .innerJoin(triagens, eq(decisoes.triagemId, triagens.id))
      .orderBy(decisoes.triagemId, desc(decisoes.decididoEm)),
  ]);

  const porRun = new Map<string, Passo[]>();
  for (const p of passos) {
    const lista = porRun.get(p.runId) ?? [];
    lista.push({ runId: p.runId, stepIndex: p.stepIndex, kind: p.kind, toolName: p.toolName, resumo: resumir(p.payload) });
    porRun.set(p.runId, lista);
  }

  const cartoes: CartaoIncidente[] = fila.map((i) => ({
    ...i,
    passos: i.triagem?.runId ? (porRun.get(i.triagem.runId) ?? []) : [],
  }));
  return { cartoes, concordancia: concordancia(pares) };
}
