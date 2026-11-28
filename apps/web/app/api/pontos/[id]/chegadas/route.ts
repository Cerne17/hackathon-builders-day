import { createDb } from "@repo/db";
import { consultaChegadasPonto } from "@repo/shared";
import { z } from "zod";
import { chegadasDoPonto } from "@/lib/consultas-passageiro";
import { erroConsulta } from "@/lib/passageiro";
import { contextoHttp } from "@/lib/relogio";

/**
 * GET /api/pontos/:id/chegadas?t=<ISO>&uso=<embarque|desembarque>
 * Next buses at a stop with ETA, p10–p90 band and GPS age, plus the lines
 * that serve it and their planned headway. `t` defaults to the simulated clock.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/pontos/[id]/chegadas">) {
  const { id } = await ctx.params;
  const q = consultaChegadasPonto.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));

  const db = createDb();
  const contexto = await contextoHttp(db, q.data.t);
  if (contexto instanceof Response) return contexto;
  const T = contexto.instante;
  const r = await chegadasDoPonto(db, id, contexto, q.data.uso);
  if (!r) return Response.json({ erro: "Ponto não encontrado" }, { status: 404 });

  return Response.json({ instante: new Date(T).toISOString(), ...r });
}
