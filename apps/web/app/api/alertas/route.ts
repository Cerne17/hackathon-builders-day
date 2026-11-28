import { createDb, eq, gtfsRoutes, gtfsShapes, inArray } from "@repo/db";
import { consultaAlertas } from "@repo/shared";
import { z } from "zod";
import { alertasPublicados, erroConsulta } from "@/lib/passageiro";
import { contextoHttp } from "@/lib/relogio";

/**
 * GET /api/alertas?ponto=<stop_id,...>&linha=<número ou shape_id,...>&t=<ISO>
 * Alerts published by the SMTR operator (#26) for stops and/or lines. Lists
 * are comma-separated, so the favorites screen asks once for all of them.
 * Only alerts on events detected by `t` (default: shared simulated clock), #83.
 */
export async function GET(req: Request) {
  const q = consultaAlertas.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));
  const db = createDb();
  let servicos: string[] | undefined;
  if (q.data.linha) {
    // Accept shape ids too: alerts are keyed by the line number (`servico`).
    const shapes = await db
      .select({ shapeId: gtfsShapes.shapeId, linha: gtfsRoutes.shortName })
      .from(gtfsShapes)
      .innerJoin(gtfsRoutes, eq(gtfsShapes.routeId, gtfsRoutes.routeId))
      .where(inArray(gtfsShapes.shapeId, q.data.linha));
    const porShape = new Map(shapes.map((s) => [s.shapeId, s.linha]));
    servicos = q.data.linha.map((l) => porShape.get(l) ?? l);
  }
  const contexto = await contextoHttp(db, q.data.t);
  if (contexto instanceof Response) return contexto;
  const T = contexto.instante;
  const alertas = await alertasPublicados(db, { stopIds: q.data.ponto, servicos, T, fonte: contexto.fonte });
  return Response.json({ alertas });
}
