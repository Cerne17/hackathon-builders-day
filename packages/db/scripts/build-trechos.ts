/**
 * Builds typical segment times from the observed arrivals of the history
 * Saturdays (data/…/historico/chegadas-observadas-*.csv.gz) into
 * `trecho_tempos` and `tracado_velocidades`.
 *
 *   pnpm trechos:build        (after gtfs:load)
 *
 * A segment is consecutive stops seq → seq + 1 of a shape. Its time is the
 * difference between the vehicle's observed arrivals at both stops, so it
 * includes the dwell at the first stop. Slots are 15 minutes of Rio local time.
 */
import { existsSync } from "node:fs";
import { arquivosDeChegadas, calcularTrechos } from "../src/calcular-trechos";
import { createDb, sql, tracadoVelocidades, trechoTempos } from "../src/index";

const localEnv = new URL("../../../apps/web/.env.local", import.meta.url);
if (!process.env.DATABASE_URL && existsSync(localEnv)) process.loadEnvFile(localEnv);

const arquivos = arquivosDeChegadas(new URL("../../../data/builders-day-rio/mobilidade/historico/", import.meta.url));
if (!arquivos.length) throw new Error("No history arrivals found. Run `pnpm data:fetch` first.");

const db = createDb();
const paradas = (await db.execute(sql`select shape_id, seq, stop_id, dist_m from gtfs_shape_stops`)).rows as {
  shape_id: string;
  seq: number;
  stop_id: string;
  dist_m: number;
}[];
const r = await calcularTrechos({ arquivos, paradas });

console.log(
  `${r.lidas} chegadas lidas (${arquivos.length} sábados), ${r.semSeq} sem traçado/ponto carregado; ` +
    `${r.trechos.length} linhas de trecho, ${r.velocidades.length} de velocidade; ` +
    `pares: ${r.pares.consecutivos} consecutivos, ${r.pares.distribuidos} com pontos pulados, ${r.pares.descartados} descartados`,
);

await db.execute(sql`truncate trecho_tempos, tracado_velocidades`);
for (let i = 0; i < r.trechos.length; i += 2000) await db.insert(trechoTempos).values(r.trechos.slice(i, i + 2000));
for (let i = 0; i < r.velocidades.length; i += 2000)
  await db.insert(tracadoVelocidades).values(r.velocidades.slice(i, i + 2000));
console.log("trecho_tempos and tracado_velocidades loaded.");
