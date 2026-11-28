import { investigarETriar, rastroNoBanco } from "@repo/agent";
import { createDb, triagens } from "@repo/db";
import { contextoDaConsulta, validarContexto } from "@/lib/relogio";
import { dadosDoIncidente } from "@/lib/dados-incidentes-smtr";
import { exigirOperador } from "@/lib/sessao";

// Two agent loops (Monitor, then Triagem), each with several model calls.
export const maxDuration = 60;

/**
 * POST /api/eventos/:id/investigar
 * Runs the Line Monitor (model A) and then the triage agent (model B) on one
 * event, stores the triage in `triagens` (both traces in `agent_runs` /
 * `agent_steps`) and returns parecer + triage for the operator to decide.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const negado = await exigirOperador(req);
  if (negado) return negado;

  const { id: idEvento } = await ctx.params;

  const db = createDb();
  // Only events of the current source (ADR 0010): a demo event is "not found" live.
  const contexto = await contextoDaConsulta(db);
  const conflito = validarContexto(req, contexto);
  if (conflito) return conflito;
  const dados = await dadosDoIncidente(db, contexto, idEvento);
  if (!dados || !(await dados.buscarEvento(idEvento))) {
    return Response.json({ erro: "Evento não encontrado" }, { status: 404 });
  }

  const r = await investigarETriar({ idEvento, dados, rastro: rastroNoBanco(db, contexto) });

  const [salva] = await db
    .insert(triagens)
    .values({
      idEvento,
      modeloTriagem: r.triagem.model,
      confiancaTriagem: r.triagem.triagem.confianca,
      recomendacao: r.triagem.triagem.recomendacao,
      textoSugerido: r.triagem.triagem.textoSugerido,
      justificativa: r.triagem.triagem.justificativa,
      runId: r.triagem.runId,
      monitorRunId: r.monitor.runId,
    })
    .returning();

  return Response.json({
    parecer: r.monitor.parecer,
    monitor: { runId: r.monitor.runId, model: r.monitor.model, passos: r.monitor.passos },
    triagem: salva,
    passos: r.triagem.passos,
  });
}
