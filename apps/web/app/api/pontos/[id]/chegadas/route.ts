import { createDb, eq, gtfsStops, intervaloPlanejado, linhasDoPonto } from "@repo/db";
import { consultaChegadas } from "@repo/shared";
import { z } from "zod";
import { chegadasNoPonto, erroConsulta, horaLocal, instanteDaConsulta } from "@/lib/passageiro";

/**
 * GET /api/pontos/:id/chegadas?t=<ISO>
 * Next buses at a stop with ETA, p10–p90 band and GPS age, plus the lines
 * that serve it and their planned headway. `t` defaults to the simulated clock.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/pontos/[id]/chegadas">) {
  const { id } = await ctx.params;
  const q = consultaChegadas.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));

  const db = createDb();
  const [ponto] = await db
    .select({ stopId: gtfsStops.stopId, nome: gtfsStops.stopName, lat: gtfsStops.lat, lon: gtfsStops.lon })
    .from(gtfsStops)
    .where(eq(gtfsStops.stopId, id))
    .limit(1);
  if (!ponto) return Response.json({ erro: "Ponto não encontrado" }, { status: 404 });

  const T = await instanteDaConsulta(db, q.data.t);
  const { dia, minutosDoDia } = horaLocal(T);
  const linhas = await linhasDoPonto(db, id);
  const unicas = [...new Map(linhas.map((l) => [l.shapeId, l])).values()];
  const [chegadas, intervalos] = await Promise.all([
    chegadasNoPonto(db, id, unicas.map((l) => l.shapeId), T),
    Promise.all(unicas.map((l) => intervaloPlanejado(db, { shapeId: l.shapeId, dia, segundosDoDia: minutosDoDia * 60 }))),
  ]);

  return Response.json({
    instante: new Date(T).toISOString(),
    ponto,
    linhas: unicas.map((l, i) => ({
      shapeId: l.shapeId,
      linha: l.linha,
      nome: l.nome,
      destino: l.destino,
      cor: l.cor,
      intervaloMin: intervalos[i] === null ? null : Math.round(intervalos[i]! / 60),
    })),
    chegadas,
  });
}
