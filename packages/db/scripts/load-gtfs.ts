/**
 * Loads the event's GTFS into Neon: stops, routes, one representative trip per
 * shape (stop sequence + planned offsets), full shape polylines and headways.
 *
 *   pnpm gtfs:load [path/to/gtfs_schedule.zip]
 *
 * Idempotent: clears the gtfs_* tables and reloads them.
 */
import { existsSync, readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { unzipSync } from "fflate";
import { createDb, gtfsHeadways, gtfsRoutes, gtfsShapeStops, gtfsShapes, gtfsStops, sql } from "../src/index";

const localEnv = new URL("../../../apps/web/.env.local", import.meta.url);
if (!process.env.DATABASE_URL && existsSync(localEnv)) process.loadEnvFile(localEnv);

const zipPath =
  process.argv[2] ??
  new URL("../../../data/builders-day-rio/mobilidade/referencias/gtfs_schedule.zip", import.meta.url).pathname;
if (!existsSync(zipPath)) throw new Error(`GTFS not found at ${zipPath}. Run \`pnpm data:fetch\` first.`);

type Row = Record<string, string>;
const files = unzipSync(readFileSync(zipPath));
const read = (name: string): Row[] =>
  parse(Buffer.from(files[name]), { columns: true, bom: true, skip_empty_lines: true, relax_column_count: true });

/** "29:00:00" → 104400. GTFS times may pass 24h. */
const seconds = (hms: string) => {
  const [h, m, s] = hms.split(":").map(Number);
  return h * 3600 + m * 60 + s;
};
const nullIfEmpty = (v: string | undefined) => (v === undefined || v === "" ? null : v);

type TipoDia = "util" | "sabado" | "domingo";
/**
 * Every day type a service runs on: a service for the whole week has
 * headways on weekdays, Saturday and Sunday, so the app answers for any day.
 */
const DIAS: Record<string, TipoDia[]> = {};
for (const c of read("calendar.txt")) {
  const util = ["monday", "tuesday", "wednesday", "thursday", "friday"].some((d) => c[d] === "1");
  DIAS[c.service_id] = [
    ...(util ? (["util"] as const) : []),
    ...(c.saturday === "1" ? (["sabado"] as const) : []),
    ...(c.sunday === "1" ? (["domingo"] as const) : []),
  ];
}
/**
 * One representative trip per shape gives the stop order and planned offsets.
 * Offsets can differ by day type; the Saturday trip is kept first so the
 * event's ETA scores stay as validated. Headways below cover every day type.
 */
const PREFERENCIA = { sabado: 0, util: 1, domingo: 2 } as const;
const preferencia = (serviceId: string) => Math.min(3, ...(DIAS[serviceId] ?? []).map((d) => PREFERENCIA[d]));

console.time("parse");
const stops = read("stops.txt");
const routes = read("routes.txt");
const trips = read("trips.txt");

// Representative trip per shape (stops and planned offsets); headways below cover every day type.
const repTrip = new Map<string, Row>();
for (const t of trips) {
  const cur = repTrip.get(t.shape_id);
  if (!cur || preferencia(t.service_id) < preferencia(cur.service_id)) repTrip.set(t.shape_id, t);
}
const repIds = new Set([...repTrip.values()].map((t) => t.trip_id));
const tripShape = new Map(trips.map((t) => [t.trip_id, t]));

const seqByTrip = new Map<string, Row[]>();
for (const st of read("stop_times.txt")) {
  if (!repIds.has(st.trip_id)) continue;
  const list = seqByTrip.get(st.trip_id) ?? [];
  list.push(st);
  seqByTrip.set(st.trip_id, list);
}

const shapePts = new Map<string, [number, number, number][]>();
const shapeRows = read("shapes.txt").sort(
  (a, b) => a.shape_id.localeCompare(b.shape_id) || Number(a.shape_pt_sequence) - Number(b.shape_pt_sequence),
);
for (const p of shapeRows) {
  const list = shapePts.get(p.shape_id) ?? [];
  list.push([Number(p.shape_pt_lon), Number(p.shape_pt_lat), Number(p.shape_dist_traveled || 0)]);
  shapePts.set(p.shape_id, list);
}

const headways = new Map<string, typeof gtfsHeadways.$inferInsert>();
for (const f of read("frequencies.txt")) {
  const t = tripShape.get(f.trip_id);
  if (!t || !repTrip.has(t.shape_id)) continue;
  for (const dia of DIAS[t.service_id] ?? []) {
    const row = {
      shapeId: t.shape_id,
      dia,
      inicioS: seconds(f.start_time),
      fimS: seconds(f.end_time),
      headwayS: Number(f.headway_secs),
    };
    const key = `${row.shapeId}|${row.dia}|${row.inicioS}`;
    const cur = headways.get(key);
    if (!cur || row.headwayS < cur.headwayS) headways.set(key, row);
  }
}
console.timeEnd("parse");

const shapeInserts: (typeof gtfsShapes.$inferInsert)[] = [];
const stopSeqInserts: (typeof gtfsShapeStops.$inferInsert)[] = [];
let semDist = 0;
for (const [shapeId, t] of repTrip) {
  const pts = shapePts.get(shapeId);
  const seq = (seqByTrip.get(t.trip_id) ?? []).sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
  if (!pts?.length || !seq.length) continue;
  shapeInserts.push({
    shapeId,
    routeId: t.route_id,
    directionId: t.direction_id === "" ? null : Number(t.direction_id),
    headsign: nullIfEmpty(t.trip_headsign),
    tripId: t.trip_id,
    comprimentoM: pts[pts.length - 1][2],
    pontos: pts,
  });
  const t0 = seconds(seq[0].arrival_time);
  seq.forEach((st, i) => {
    if (st.shape_dist_traveled === "") semDist++;
    stopSeqInserts.push({
      shapeId,
      seq: i,
      stopId: st.stop_id,
      distM: Number(st.shape_dist_traveled || 0),
      offsetS: seconds(st.arrival_time) - t0,
    });
  });
}

const db = createDb();
async function insertChunks<T>(label: string, rows: T[], size: number, insert: (chunk: T[]) => Promise<unknown>) {
  console.time(label);
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
  console.timeEnd(label);
  console.log(`  ${label}: ${rows.length} rows`);
}

await db.execute(sql`truncate gtfs_headways, gtfs_shape_stops, gtfs_shapes, gtfs_routes, gtfs_stops`);

await insertChunks("gtfs_stops", stops, 1000, (c) =>
  db.insert(gtfsStops).values(
    c.map((s) => ({
      stopId: s.stop_id,
      stopCode: nullIfEmpty(s.stop_code),
      stopName: s.stop_name,
      lat: Number(s.stop_lat),
      lon: Number(s.stop_lon),
      locationType: Number(s.location_type || 0),
      parentStation: nullIfEmpty(s.parent_station),
    })),
  ),
);
await insertChunks("gtfs_routes", routes, 1000, (c) =>
  db.insert(gtfsRoutes).values(
    c.map((r) => ({
      routeId: r.route_id,
      agencyId: nullIfEmpty(r.agency_id),
      shortName: r.route_short_name,
      longName: nullIfEmpty(r.route_long_name),
      routeType: Number(r.route_type),
      color: nullIfEmpty(r.route_color),
      textColor: nullIfEmpty(r.route_text_color),
    })),
  ),
);
await insertChunks("gtfs_shapes", shapeInserts, 40, (c) => db.insert(gtfsShapes).values(c));
await insertChunks("gtfs_shape_stops", stopSeqInserts, 2000, (c) => db.insert(gtfsShapeStops).values(c));
await insertChunks("gtfs_headways", [...headways.values()], 2000, (c) => db.insert(gtfsHeadways).values(c));

if (semDist) console.warn(`warning: ${semDist} stop_times without shape_dist_traveled (stored as 0)`);
console.log("GTFS loaded.");
