/**
 * Vehicle → shape link check at read time (#142). The replay stores the
 * shape_id the GPS reported; a vehicle only counts as on that shape when its
 * service matches the shape's line and it is near the polyline. Same rule as
 * the replay loader (`motivoVinculoInvalido`), so rows loaded before that check
 * existed are filtered too.
 */
import { type Db, eq, gtfsRoutes, gtfsShapes, inArray } from "@repo/db";
import { type MotivoVinculoInvalido, type TracadoGps, motivoVinculoInvalido } from "@repo/gps";

export type Vinculo = "ok" | "sem_shape" | "recusado";

type ComShape = { servico: string | null; shapeId: string | null; lat: number; lon: number };

const LOTE = 32;
/** Shapes are static GTFS: cached per function instance, `null` for unknown ids. */
const cache = new Map<string, TracadoGps | null>();

/** Polyline and line of each shape id, read once per instance. */
export async function tracadosDosVeiculos(db: Db, shapeIds: Iterable<string | null>): Promise<Map<string, TracadoGps>> {
  const faltam = [...new Set([...shapeIds].filter((id): id is string => id !== null && !cache.has(id)))];
  const lotes: string[][] = [];
  for (let i = 0; i < faltam.length; i += LOTE) lotes.push(faltam.slice(i, i + LOTE));
  await Promise.all(
    lotes.map(async (ids) => {
      const rows = await db
        .select({ shapeId: gtfsShapes.shapeId, linha: gtfsRoutes.shortName, pontos: gtfsShapes.pontos })
        .from(gtfsShapes)
        .innerJoin(gtfsRoutes, eq(gtfsRoutes.routeId, gtfsShapes.routeId))
        .where(inArray(gtfsShapes.shapeId, ids));
      for (const id of ids) cache.set(id, null);
      for (const { shapeId, linha, pontos } of rows) cache.set(shapeId, { linha, pontos });
    }),
  );
  const out = new Map<string, TracadoGps>();
  for (const id of shapeIds) {
    const t = id === null ? null : cache.get(id);
    if (id !== null && t) out.set(id, t);
  }
  return out;
}

/** The vehicle with `shapeId` kept only when the link holds, plus why it was refused. */
export function vincular<V extends ComShape>(v: V, tracados: ReadonlyMap<string, TracadoGps>) {
  if (v.shapeId === null) return { ...v, vinculo: "sem_shape" as Vinculo, motivoVinculo: null };
  const motivo: MotivoVinculoInvalido | null = motivoVinculoInvalido(v, tracados.get(v.shapeId));
  return motivo
    ? { ...v, shapeId: null, vinculo: "recusado" as Vinculo, motivoVinculo: motivo }
    : { ...v, vinculo: "ok" as Vinculo, motivoVinculo: null };
}
