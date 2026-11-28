/**
 * Server-side data for the operator panel (#24): the prioritized queue, the
 * agent steps behind each triage and the AI × human agreement.
 */
import { type Db, agentRuns, agentSteps, and, asc, decisoes, desc, eq, eventos, inArray, sql, triagens } from "@repo/db";
import { concordancia, filaNoInstante } from "@repo/incidentes";
import { type IncidenteDaFila, filaDeIncidentes } from "@repo/incidentes/db";
import type { ContextoOperacao } from "@repo/shared";

export type Passo = { runId: string; stepIndex: number; kind: string; toolName: string | null; resumo: string };

/** Parecer of the Line Monitor (model A), as stored in `agent_runs.output`. */
export type ParecerMonitor = {
  confirmado: boolean;
  confiancaAjustada: number;
  resumo: string;
  achados: string[];
  causaProvavel: string | null;
};

/** The Line Monitor's investigation behind a card: its run, steps and parecer (#57). */
export type InvestigacaoMonitor = {
  runId: string;
  model: string;
  status: string;
  erro: string | null;
  parecer: ParecerMonitor | null;
  passos: Passo[];
};

export type CartaoIncidente = IncidenteDaFila & { passos: Passo[]; monitor: InvestigacaoMonitor | null };

/** Short, readable summary of a step payload for the card (full payload stays in the trace). */
function resumir(payload: unknown): string {
  const s = typeof payload === "string" ? payload : JSON.stringify(payload);
  return s.length > 160 ? `${s.slice(0, 157)}…` : s;
}

/**
 * The operator panel in a context: only incidents and events of its source
 * detected up to its instant (availability rule, #56; ADR 0010), highest
 * priority first.
 */
export async function painelDoOperador(db: Db, { fonte, instante: T }: ContextoOperacao) {
  // The whole replay's incidents fit in one query; the clock filter is in code.
  const fila = filaNoInstante(await filaDeIncidentes(db, fonte, 500), T).slice(0, 60);

  // Monitor runs: the one linked to the triage, or, for an incident not triaged
  // yet, the latest Monitor run on any of its events (it may have failed).
  const ligados = fila.map((i) => i.triagem?.monitorRunId).filter((x): x is string => !!x);
  // Triages stored before the link existed fall back to the Monitor run on the same event.
  const semTriagem = fila.flatMap((i) =>
    !i.triagem ? i.eventos.map((e) => e.idEvento) : i.triagem.monitorRunId ? [] : [i.triagem.idEvento],
  );
  const runsMonitor =
    ligados.length || semTriagem.length
      ? await db
          .select({
            id: agentRuns.id,
            model: agentRuns.model,
            status: agentRuns.status,
            error: agentRuns.error,
            output: agentRuns.output,
            idEvento: sql<string>`${agentRuns.input}->>'idEvento'`,
            startedAt: agentRuns.startedAt,
          })
          .from(agentRuns)
          .where(
            and(
              eq(agentRuns.agent, "monitor"),
              sql`(${ligados.length ? sql`${agentRuns.id} in ${ligados}` : sql`false`} or ${
                semTriagem.length ? sql`${agentRuns.input}->>'idEvento' in ${semTriagem}` : sql`false`
              })`,
            ),
          )
          .orderBy(desc(agentRuns.startedAt))
      : [];
  const runPorId = new Map(runsMonitor.map((r) => [r.id, r]));
  const ultimoPorEvento = new Map<string, (typeof runsMonitor)[number]>();
  for (const r of runsMonitor) if (!ultimoPorEvento.has(r.idEvento)) ultimoPorEvento.set(r.idEvento, r);

  const runIds = [
    ...fila.map((i) => i.triagem?.runId).filter((x): x is string => !!x),
    ...runsMonitor.map((r) => r.id),
  ];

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
      .innerJoin(eventos, eq(triagens.idEvento, eventos.idEvento))
      .where(eq(eventos.fonte, fonte))
      .orderBy(decisoes.triagemId, desc(decisoes.decididoEm)),
  ]);

  const porRun = new Map<string, Passo[]>();
  for (const p of passos) {
    const lista = porRun.get(p.runId) ?? [];
    lista.push({ runId: p.runId, stepIndex: p.stepIndex, kind: p.kind, toolName: p.toolName, resumo: resumir(p.payload) });
    porRun.set(p.runId, lista);
  }

  const cartoes: CartaoIncidente[] = fila.map((i) => {
    const run = i.triagem
      ? i.triagem.monitorRunId
        ? runPorId.get(i.triagem.monitorRunId)
        : ultimoPorEvento.get(i.triagem.idEvento)
      : i.eventos.map((e) => ultimoPorEvento.get(e.idEvento)).find(Boolean);
    return {
      ...i,
      passos: i.triagem?.runId ? (porRun.get(i.triagem.runId) ?? []) : [],
      monitor: run
        ? {
            runId: run.id,
            model: run.model,
            status: run.status,
            erro: run.error,
            parecer: run.status === "succeeded" ? (run.output as ParecerMonitor) : null,
            passos: porRun.get(run.id) ?? [],
          }
        : null,
    };
  });
  return { cartoes, concordancia: concordancia(pares) };
}
