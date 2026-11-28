import { createDb, eq, gtfsRoutes, gtfsShapes } from "@repo/db";
import { consultaAlertas } from "@repo/shared";
import { z } from "zod";
import { alertasPublicados, erroConsulta } from "@/lib/passageiro";

/**
 * GET /api/alertas?ponto=<stop_id>&linha=<número ou shape_id>
 * Alerts approved by the SMTR operator for a stop and/or a line.
 */
export async function GET(req: Request) {
  const q = consultaAlertas.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));
  const db = createDb();
  let servicos: string[] | undefined;
  if (q.data.linha) {
    // Accept a shape id too: alerts are keyed by the line number (`servico`).
    const [s] = await db
      .select({ linha: gtfsRoutes.shortName })
      .from(gtfsShapes)
      .innerJoin(gtfsRoutes, eq(gtfsShapes.routeId, gtfsRoutes.routeId))
      .where(eq(gtfsShapes.shapeId, q.data.linha))
      .limit(1);
    servicos = [s?.linha ?? q.data.linha];
  }
  const alertas = await alertasPublicados(db, { stopIds: q.data.ponto ? [q.data.ponto] : undefined, servicos });
  return Response.json({ alertas });
}
