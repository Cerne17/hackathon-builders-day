/**
 * Acceptance check for the GTFS load (issue #9): row counts, sample answers
 * and query latency against Neon.   pnpm gtfs:check
 */
import { createReadStream, existsSync } from "node:fs";
import readline from "node:readline";
import { createGunzip } from "node:zlib";
import { createDb, intervaloPlanejado, linhasDoPonto, pontosDoTracado, pontosProximos, sql } from "../src/index";

const localEnv = new URL("../../../apps/web/.env.local", import.meta.url);
if (!process.env.DATABASE_URL && existsSync(localEnv)) process.loadEnvFile(localEnv);
const db = createDb();

async function timed<T>(label: string, fn: () => Promise<T>) {
  await fn(); // warm the connection and the plan
  const t0 = performance.now();
  const r = await fn();
  const ms = Math.round(performance.now() - t0);
  console.log(`${ms < 200 ? "OK  " : "SLOW"} ${String(ms).padStart(4)} ms  ${label}`);
  return r;
}

const contagens = await db.execute(sql`
  select (select count(*) from gtfs_stops) stops, (select count(*) from gtfs_routes) routes,
         (select count(*) from gtfs_shapes) shapes, (select count(*) from gtfs_shape_stops) shape_stops,
         (select count(*) from gtfs_headways) headways`);
console.log(contagens.rows[0]);

// Praça Tiradentes, Centro
const perto = await timed("pontosProximos(Praça Tiradentes, 500 m)", () =>
  pontosProximos(db, { lat: -22.9068, lon: -43.1831, raioM: 500 }),
);
console.log(`  ${perto.length} pontos; mais perto: ${perto[0]?.stopName} (${Math.round(perto[0]?.distanciaM ?? 0)} m)`);

const linhas = await timed(`linhasDoPonto(${perto[0].stopId})`, () => linhasDoPonto(db, perto[0].stopId));
console.log(`  linhas: ${[...new Set(linhas.map((l) => l.linha))].slice(0, 12).join(", ")}`);

const shapeId = linhas[0].shapeId;
const seq = await timed(`pontosDoTracado(${shapeId})`, () => pontosDoTracado(db, shapeId));
console.log(`  ${seq.length} pontos: ${seq[0].stopName} → ${seq[seq.length - 1].stopName}`);

const hw = await timed(`intervaloPlanejado(${shapeId}, sábado 10h30)`, () =>
  intervaloPlanejado(db, { shapeId, dia: "sabado", segundosDoDia: 10.5 * 3600 }),
);
console.log(`  intervalo: ${hw === null ? "sem viagem planejada" : `${Math.round(hw / 60)} min`}`);

// GPS → GTFS link: share of GPS records whose shape_id is one of our shapes.
const gpsPath = new URL("../../../data/builders-day-rio/mobilidade/caso-adicional/gps.jsonl.gz", import.meta.url);
if (existsSync(gpsPath)) {
  const nossos = new Set((await db.execute(sql`select shape_id from gtfs_shapes`)).rows.map((r) => r.shape_id));
  let total = 0;
  let comShape = 0;
  let achou = 0;
  const linhas = readline.createInterface({ input: createReadStream(gpsPath).pipe(createGunzip()) });
  for await (const l of linhas) {
    for (const r of JSON.parse(l).registros ?? []) {
      total++;
      if (r.shape_id) {
        comShape++;
        if (nossos.has(r.shape_id)) achou++;
      }
    }
  }
  console.log(
    `GPS caso adicional: ${total} registros, ${comShape} com shape_id, ${achou} (${((100 * achou) / comShape).toFixed(1)}%) ligam a um traçado carregado`,
  );
}
