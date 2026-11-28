/**
 * Builds the per-minute replay of Saturday A and loads it into `posicoes_replay`.
 *
 *   pnpm data:fetch
 *   cd apps/web && vercel env pull .env.local
 *   pnpm --filter @repo/gps replay:carregar
 *
 * Idempotent: clears the table first. Without DATABASE_URL it only prints stats.
 */
import { createDb, posicoesReplay, relogioSimulado, sql } from "@repo/db";
import { relogioPadrao } from "../src/index";
import { GPS_SABADO_A, carregarEnvLocal, snapshotsDoArquivo } from "./comum";
import { carregarTracados } from "./tracados";

const LOTE = 2_000;

carregarEnvLocal();
const db = process.env.DATABASE_URL ? createDb() : null;
if (!db) console.warn("DATABASE_URL não definido: só vou calcular e mostrar as contagens.");

const tracados = await carregarTracados(db);
const gen = snapshotsDoArquivo(GPS_SABADO_A, tracados);
let linhas = 0;
let minutos = 0;
let r = await gen.next();
if (r.done) throw new Error("Arquivo GPS sem snapshots.");
if (db) await db.delete(posicoesReplay);
while (!r.done) {
  const { instante, posicoes } = r.value;
  minutos++;
  linhas += posicoes.length;
  if (db) {
    const rows = posicoes.map((p) => ({
      instante: new Date(instante),
      idVeiculo: p.idVeiculo,
      servico: p.servico,
      sentido: p.sentido,
      shapeId: p.shapeId,
      latitude: p.lat,
      longitude: p.lon,
      velocidade: p.velocidade,
      registradoEm: new Date(p.registradoEm),
      idadeS: p.idadeS,
    }));
    for (let i = 0; i < rows.length; i += LOTE) await db.insert(posicoesReplay).values(rows.slice(i, i + LOTE));
    process.stdout.write(`\r${new Date(instante).toISOString()}  ${linhas} linhas`);
  }
  r = await gen.next();
}

console.log(`\nMinutos: ${minutos}, linhas de snapshot: ${linhas}`);
console.log("Registros por destino na limpeza:", r.value.limpeza);
console.log("Vínculos ao GTFS removidos:", r.value.vinculos);

if (db) {
  const e = relogioPadrao();
  await db
    .insert(relogioSimulado)
    .values({ id: 1, instanteBase: new Date(e.instanteBase), ancoraReal: new Date(e.ancoraReal), velocidade: e.velocidade, pausado: e.pausado })
    .onConflictDoNothing();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(posicoesReplay);
  console.log(`posicoes_replay tem ${n} linhas.`);
}
