import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import type { Db } from "./index";
import { gtfsHeadways, gtfsRoutes, gtfsShapeStops, gtfsShapes, gtfsStops } from "./schema";

const M_POR_GRAU_LAT = 111_320;

/** Great-circle distance in meters, as SQL over gtfs_stops.lat/lon. */
const distanciaM = (lat: number, lon: number) => sql<number>`(
  2 * 6371000 * asin(sqrt(
    power(sin(radians(${gtfsStops.lat} - ${lat}) / 2), 2) +
    cos(radians(${lat})) * cos(radians(${gtfsStops.lat})) *
    power(sin(radians(${gtfsStops.lon} - ${lon}) / 2), 2)
  ))
)`;

/** Bus stops within `raioM` of a point, nearest first. Uses the lat/lon index via a bounding box. */
export async function pontosProximos(
  db: Db,
  { lat, lon, raioM = 500, limite = 30 }: { lat: number; lon: number; raioM?: number; limite?: number },
) {
  const dLat = raioM / M_POR_GRAU_LAT;
  const dLon = raioM / (M_POR_GRAU_LAT * Math.cos((lat * Math.PI) / 180));
  const dist = distanciaM(lat, lon);
  return db
    .select({
      stopId: gtfsStops.stopId,
      stopName: gtfsStops.stopName,
      lat: gtfsStops.lat,
      lon: gtfsStops.lon,
      distanciaM: dist,
    })
    .from(gtfsStops)
    .where(
      and(
        eq(gtfsStops.locationType, 0),
        gte(gtfsStops.lat, lat - dLat),
        lte(gtfsStops.lat, lat + dLat),
        gte(gtfsStops.lon, lon - dLon),
        lte(gtfsStops.lon, lon + dLon),
        lte(dist, raioM),
      ),
    )
    .orderBy(dist)
    .limit(limite);
}

/** A shape's stops in travel order, with distance along the shape and planned offset. */
export async function pontosDoTracado(db: Db, shapeId: string) {
  return db
    .select({
      seq: gtfsShapeStops.seq,
      stopId: gtfsShapeStops.stopId,
      stopName: gtfsStops.stopName,
      lat: gtfsStops.lat,
      lon: gtfsStops.lon,
      distM: gtfsShapeStops.distM,
      offsetS: gtfsShapeStops.offsetS,
    })
    .from(gtfsShapeStops)
    .innerJoin(gtfsStops, eq(gtfsShapeStops.stopId, gtfsStops.stopId))
    .where(eq(gtfsShapeStops.shapeId, shapeId))
    .orderBy(asc(gtfsShapeStops.seq));
}

/** Lines (one row per shape/direction) that serve a stop. */
export async function linhasDoPonto(db: Db, stopId: string) {
  return db
    .select({
      shapeId: gtfsShapes.shapeId,
      routeId: gtfsRoutes.routeId,
      linha: gtfsRoutes.shortName,
      nome: gtfsRoutes.longName,
      destino: gtfsShapes.headsign,
      directionId: gtfsShapes.directionId,
      cor: gtfsRoutes.color,
      seq: gtfsShapeStops.seq,
    })
    .from(gtfsShapeStops)
    .innerJoin(gtfsShapes, eq(gtfsShapeStops.shapeId, gtfsShapes.shapeId))
    .innerJoin(gtfsRoutes, eq(gtfsShapes.routeId, gtfsRoutes.routeId))
    .where(eq(gtfsShapeStops.stopId, stopId))
    .orderBy(asc(gtfsRoutes.shortName));
}

/**
 * Planned headway (seconds) for a shape at a time of day. Falls back to the
 * weekday schedule when the shape has no Saturday/Sunday service. Null if the
 * line has no planned trip at that time.
 */
export async function intervaloPlanejado(
  db: Db,
  { shapeId, dia, segundosDoDia }: { shapeId: string; dia: "util" | "sabado" | "domingo"; segundosDoDia: number },
): Promise<number | null> {
  const linhas = await db
    .select({ dia: gtfsHeadways.dia, headwayS: gtfsHeadways.headwayS })
    .from(gtfsHeadways)
    .where(
      and(
        eq(gtfsHeadways.shapeId, shapeId),
        lte(gtfsHeadways.inicioS, segundosDoDia),
        sql`${gtfsHeadways.fimS} > ${segundosDoDia}`,
      ),
    );
  const doDia = linhas.find((l) => l.dia === dia) ?? linhas.find((l) => l.dia === "util");
  return doDia?.headwayS ?? null;
}
