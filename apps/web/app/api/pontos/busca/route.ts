import { createDb, eq, gtfsRoutes, gtfsShapeStops, gtfsShapes, gtfsStops, inArray, sql } from "@repo/db";
import { type ResultadoBuscaApi, consultaBusca } from "@repo/shared";
import { z } from "zod";
import { erroConsulta } from "@/lib/passageiro";

const COM_ACENTO = "áàâãäéèêëíìîïóòôõöúùûüç";
const SEM_ACENTO = "aaaaaeeeeiiiiooooouuuuc";

/**
 * GET /api/pontos/busca?q=
 * Destination search by GTFS stop name, case- and accent-insensitive, shortest
 * names first. Stops sharing a name collapse into one result with its lines.
 */
export async function GET(req: Request) {
  const q = consultaBusca.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));
  const db = createDb();
  const termo = `%${q.data.q.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")}%`;
  const nome = sql`translate(lower(${gtfsStops.stopName}), ${COM_ACENTO}, ${SEM_ACENTO})`;
  const pontos = await db
    .select({ stopId: gtfsStops.stopId, nome: gtfsStops.stopName, lat: gtfsStops.lat, lon: gtfsStops.lon })
    .from(gtfsStops)
    .where(sql`${eq(gtfsStops.locationType, 0)} and ${nome} like ${termo}`)
    .orderBy(sql`length(${gtfsStops.stopName})`, gtfsStops.stopName)
    .limit(40);

  const unicos = new Map<string, (typeof pontos)[number]>();
  for (const p of pontos) if (!unicos.has(p.nome)) unicos.set(p.nome, p);
  const escolhidos = [...unicos.values()].slice(0, 8);
  const linhas = escolhidos.length
    ? await db
        .selectDistinct({ stopId: gtfsShapeStops.stopId, linha: gtfsRoutes.shortName })
        .from(gtfsShapeStops)
        .innerJoin(gtfsShapes, eq(gtfsShapeStops.shapeId, gtfsShapes.shapeId))
        .innerJoin(gtfsRoutes, eq(gtfsShapes.routeId, gtfsRoutes.routeId))
        .where(inArray(gtfsShapeStops.stopId, escolhidos.map((p) => p.stopId)))
    : [];
  const resultados: ResultadoBuscaApi[] = escolhidos.map((p) => ({
    ...p,
    linhas: linhas
      .filter((l) => l.stopId === p.stopId)
      .map((l) => l.linha)
      .sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })),
  }));
  return Response.json({ resultados });
}
