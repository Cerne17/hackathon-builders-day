/**
 * Builds the per-minute replay of a GPS file and loads it into `posicoes_replay`.
 * Any day of the week and any hours: the app takes the replay window from the
 * data, so the clock and every screen follow the file that was loaded.
 *
 *   pnpm data:fetch
 *   cd apps/web && vercel env pull .env.local
 *   pnpm --filter @repo/gps replay:carregar [arquivo.jsonl.xz]   (or GPS_ARQUIVO=…; default: main case)
 *
 * Idempotent: clears the table first. Without DATABASE_URL it only prints stats.
 */
import { createDb, posicoesReplay, relogioSimulado, sql } from "@repo/db";
import { relogioPadrao } from "../src/index";
import { GPS_PADRAO, carregarEnvLocal, snapshotsDoArquivo } from "./comum";
import { carregarTracados } from "./tracados";

const LOTE = 2_000;

carregarEnvLocal();
const db = process.env.DATABASE_URL ? createDb() : null;
if (!db) console.warn("DATABASE_URL não definido: só vou calcular e mostrar as contagens.");

const tracados = await carregarTracados(db);
const arquivo = process.argv[2] ?? GPS_PADRAO;
console.log(`GPS: ${arquivo}`);
const gen = snapshotsDoArquivo(arquivo, tracados);
let primeiro: number | undefined;
let ultimo: number | undefined;
let linhas = 0;
let minutos = 0;
let r = await gen.next();
if (r.done) throw new Error("Arquivo GPS sem snapshots.");
if (db) await db.delete(posicoesReplay);
while (!r.done) {
  const { instante, posicoes } = r.value;
  primeiro ??= instante;
  ultimo = instante;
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

if (db && primeiro !== undefined && ultimo !== undefined) {
  // A new file usually means a new day: put the shared clock inside its window.
  const e = relogioPadrao({ inicio: primeiro - 60_000, fim: ultimo });
  const valores = { instanteBase: new Date(e.instanteBase), ancoraReal: new Date(e.ancoraReal), velocidade: e.velocidade, pausado: e.pausado };
  await db.insert(relogioSimulado).values({ id: 1, ...valores }).onConflictDoUpdate({ target: relogioSimulado.id, set: valores });
  console.log(`Janela do replay: ${new Date(primeiro - 60_000).toISOString()} → ${new Date(ultimo).toISOString()}; relógio pausado no início + 30 min.`);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(posicoesReplay);
  console.log(`posicoes_replay tem ${n} linhas.`);
}
