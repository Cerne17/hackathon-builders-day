import { agentSteps, and, createDb, decisoes, desc, eq, eventos, incidentes, sql, triagens } from "@repo/db";
import { headers } from "next/headers";
import { z } from "zod";
import { contextoDaConsulta, validarContexto } from "@/lib/relogio";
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
  // Decide only within the current source (ADR 0010): a demo incident cannot be approved live.
  const contexto = await contextoDaConsulta(db);
  const conflito = validarContexto(req, contexto);
  if (conflito) return conflito;
  const { fonte, gtfsVersao } = contexto;
  if (fonte === "ao_vivo" && !gtfsVersao) return Response.json({ erro: "Catálogo ao vivo indisponível." }, { status: 409 });
  const [triagem] = await db
    .select({ id: triagens.id, runId: triagens.runId, textoSugerido: triagens.textoSugerido, recomendacao: triagens.recomendacao })
    .from(triagens)
    .innerJoin(eventos, eq(triagens.idEvento, eventos.idEvento))
    .where(and(eq(triagens.id, c.triagemId), eq(eventos.idIncidente, id), eq(eventos.fonte, fonte),
      fonte === "ao_vivo" && gtfsVersao ? eq(eventos.gtfsVersao, gtfsVersao) : undefined,
    ))
    .limit(1);
  if (!triagem) return Response.json({ erro: "Triagem não pertence a este incidente" }, { status: 404 });

  const operador = acesso.usuario.name || acesso.usuario.email;
  // Accepting keeps the suggested text; rejecting publishes nothing.
  const textoFinal = c.decisao === "ajustou" ? c.textoFinal! : c.decisao === "aceitou" ? triagem.textoSugerido : null;

  // Claim the incident atomically: of two requests at once (double click, two
  // operators), only the first moves it to "decidido"; the other gets 409.
  const [reivindicado] = await db
    .update(incidentes)
    .set({ status: "decidido" })
    .where(and(eq(incidentes.id, id), sql`${incidentes.status} <> 'decidido'`))
    .returning({ id: incidentes.id });
  if (!reivindicado) return Response.json({ erro: "Este incidente já foi decidido." }, { status: 409 });

  let decisao: typeof decisoes.$inferSelect;
  try {
    [decisao] = await db
      .insert(decisoes)
      .values({ triagemId: triagem.id, decisaoHumana: c.decisao, operador, textoFinal })
      .returning();
  } catch (e) {
    // Unique triagem_id (one decision per triage) or a write error: give the incident back.
    await db.update(incidentes).set({ status: "triado" }).where(eq(incidentes.id, id));
    const duplicada = String((e as { cause?: { code?: string } })?.cause?.code ?? (e as { code?: string })?.code) === "23505";
    if (duplicada) return Response.json({ erro: "Esta triagem já foi decidida." }, { status: 409 });
    throw e;
  }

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

export async function DELETE(req: Request, ctx: RouteContext<"/api/operador/incidentes/[id]/decisao">) {
  const acesso = await exigirPapel("operador", req.headers);
  if (!acesso.autorizado) return Response.json({ erro: acesso.erro }, { status: acesso.status });
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ erro: "Incidente inválido." }, { status: 400 });
  const db = createDb();
  const contexto = await contextoDaConsulta(db);
  const conflito = validarContexto(req, contexto);
  if (conflito) return conflito;
  const { fonte, gtfsVersao, instante } = contexto;
  if (fonte !== "ao_vivo" || !gtfsVersao) {
    return Response.json({ erro: "A retirada de avisos exige o modo ao vivo." }, { status: 409 });
  }
  const retirados = await db.update(eventos).set({
    avisoRetiradoEm: new Date(instante),
    avisoRetiradoPor: acesso.usuario.name || acesso.usuario.email,
  }).where(and(
    eq(eventos.idIncidente, id), eq(eventos.fonte, fonte), eq(eventos.gtfsVersao, gtfsVersao),
    sql`${eventos.avisoRetiradoEm} is null`,
    sql`exists (select 1 from ${triagens} join ${decisoes} on ${decisoes.triagemId} = ${triagens.id}
      where ${triagens.idEvento} = ${eventos.idEvento} and ${decisoes.decisaoHumana} in ('aceitou', 'ajustou'))`,
  )).returning({ id: eventos.idEvento });
  return Response.json({ retirados: retirados.length });
}
