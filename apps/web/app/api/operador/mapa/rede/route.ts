import { createDb, eq, gtfsRoutes, gtfsShapes, gtfsStops } from "@repo/db";
import { exigirOperador } from "@/lib/sessao";

/** One vertex every ~80 m and 5 decimals (~1 m): the whole network fits in a couple of MB. */
const PASSO_M = 80;
const r5 = (x: number) => Math.round(x * 1e5) / 1e5;

/**
 * GET /api/operador/mapa/rede
 * Static layer "linhas e pontos": every shape (simplified) and every stop.
 * The GTFS only changes on reload, so browsers may keep it for an hour.
 */
export async function GET(req: Request) {
  const negado = await exigirOperador(req);
  if (negado) return negado;
  const db = createDb();
  const [shapes, pontos] = await Promise.all([
    db
      .select({ shapeId: gtfsShapes.shapeId, linha: gtfsRoutes.shortName, destino: gtfsShapes.headsign, pontos: gtfsShapes.pontos })
      .from(gtfsShapes)
      .innerJoin(gtfsRoutes, eq(gtfsShapes.routeId, gtfsRoutes.routeId)),
    db
      .select({ stopId: gtfsStops.stopId, nome: gtfsStops.stopName, lat: gtfsStops.lat, lon: gtfsStops.lon })
      .from(gtfsStops)
      .where(eq(gtfsStops.locationType, 0)),
  ]);
  const linhas = shapes.map((s) => {
    const coords: [number, number][] = [];
    let ultimo = -Infinity;
    s.pontos.forEach(([lon, lat, d], i) => {
      if (d - ultimo >= PASSO_M || i === s.pontos.length - 1) {
        coords.push([r5(lon), r5(lat)]);
        ultimo = d;
      }
    });
    return { shapeId: s.shapeId, linha: s.linha, destino: s.destino, coords };
  });
  return Response.json(
    { linhas, pontos: pontos.map((p) => ({ ...p, lat: r5(p.lat), lon: r5(p.lon) })) },
    { headers: { "Cache-Control": "private, max-age=3600" } },
  );
}
