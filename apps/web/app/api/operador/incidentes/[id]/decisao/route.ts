import { agentSteps, and, createDb, decisoes, desc, eq, eventos, incidentes, sql, triagens } from "@repo/db";
import { headers } from "next/headers";
import { z } from "zod";
import { exigirPapel } from "@/lib/sessao";

const corpo = z
  .object({
    triagemId: z.uuid(),
    decisao: z.enum(["aceitou", "ajustou", "rejeitou"]),
    /** Edited passenger text: required when adjusting. */
    textoFinal: z.string().trim().min(10).max(400).optional(),
    /** Why the operator rejected the AI recommendation: required when rejecting. */
    motivo: z.string().trim().min(3).max(400).optional(),
    /** Simulated notification to the bus company (no integration in the event, ADR 0006 row 8). */
    notificarOperadora: z.boolean().default(false),
  })
  .refine((c) => c.decisao !== "ajustou" || c.textoFinal, { message: "Ao ajustar, informe o texto final", path: ["textoFinal"] })
  .refine((c) => c.decisao !== "rejeitou" || c.motivo, { message: "Ao rejeitar, informe o motivo", path: ["motivo"] });

/**
 * POST /api/operador/incidentes/:id/decisao
 * The operator's decision on the incident's triage. Writes `decisoes` with the
 * authenticated operator, closes the incident and appends a `human` step to
 * the triage run, so the trace shows who decided what and why.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/operador/incidentes/[id]/decisao">) {
  const acesso = await exigirPapel("operador", await headers());
  if (!acesso.autorizado) return Response.json({ erro: acesso.erro }, { status: acesso.status });

  const { id } = await ctx.params;
  const parsed = corpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ erro: "Decisão inválida", detalhes: z.treeifyError(parsed.error) }, { status: 400 });
  const c = parsed.data;

  const db = createDb();
  const [triagem] = await db
    .select({ id: triagens.id, runId: triagens.runId, textoSugerido: triagens.textoSugerido, recomendacao: triagens.recomendacao })
    .from(triagens)
    .innerJoin(eventos, eq(triagens.idEvento, eventos.idEvento))
    .where(and(eq(triagens.id, c.triagemId), eq(eventos.idIncidente, id)))
    .limit(1);
  if (!triagem) return Response.json({ erro: "Triagem não pertence a este incidente" }, { status: 404 });

  const operador = acesso.usuario.name || acesso.usuario.email;
  // Accepting keeps the suggested text; rejecting publishes nothing.
  const textoFinal = c.decisao === "ajustou" ? c.textoFinal! : c.decisao === "aceitou" ? triagem.textoSugerido : null;

  const [decisao] = await db
    .insert(decisoes)
    .values({ triagemId: triagem.id, decisaoHumana: c.decisao, operador, textoFinal })
    .returning();

  await db.update(incidentes).set({ status: "decidido" }).where(eq(incidentes.id, id));

  if (triagem.runId) {
    const [ultimo] = await db
      .select({ i: agentSteps.stepIndex })
      .from(agentSteps)
      .where(eq(agentSteps.runId, triagem.runId))
      .orderBy(desc(agentSteps.stepIndex))
      .limit(1);
    await db.insert(agentSteps).values({
      runId: triagem.runId,
      stepIndex: (ultimo?.i ?? -1) + 1,
      kind: "human",
      payload: {
        decisao: c.decisao,
        operador,
        recomendacaoIa: triagem.recomendacao,
        textoFinal,
        motivo: c.motivo ?? null,
        notificacaoOperadora: c.notificarOperadora ? { enviada: true, simulada: true } : null,
      },
    });
    await db.execute(sql`update agent_runs set status = 'succeeded', finished_at = coalesce(finished_at, now()) where id = ${triagem.runId} and status = 'waiting_human'`);
  }

  return Response.json({ decisao, notificacaoOperadora: c.notificarOperadora ? "simulada" : null });
}
