/** Opt-in operational measurement. Writes only SMTR tables; never changes the shared source. */
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { createDb, sql } from "@repo/db";
import { coletarSmtr } from "../lib/coleta-smtr";
async function main() {
const env = new URL("../.env.local", import.meta.url);
if (!process.env.DATABASE_URL && existsSync(env)) process.loadEnvFile(env);
const [minutosArg, arquivo] = process.argv.slice(2), minutos = Number(minutosArg);
if (!Number.isFinite(minutos) || minutos < 30 || minutos > 60 || !arquivo || !process.env.SMTR_GTFS_VERSION) {
  throw new Error("Uso opt-in: SMTR_GTFS_VERSION=<sha256> tsx scripts/medir-smtr.ts <30..60 minutos> <relatorio.jsonl>. Requer DATABASE_URL. Grava posições ao vivo.");
}
const db = createDb(), inicio = Date.now(), fim = inicio + minutos * 60_000;
writeFileSync(arquivo, "", { flag: "wx", mode: 0o600 });
const metrica = async () => (await db.execute(sql`select count(*)::int as linhas, count(distinct id_veiculo)::int as veiculos,
  pg_total_relation_size('posicoes_ao_vivo')::bigint::text as bytes,
  count(*) filter(where instante < now() - interval '30 minutes')::int as fora_retencao,
  min(instante) as primeira_coleta, max(instante) as ultima_coleta from posicoes_ao_vivo`)).rows[0];
const registrar = (x: object) => { const linha = JSON.stringify(x); appendFileSync(arquivo, linha + "\n"); console.log(linha); };
registrar({ fase: "inicio", em: new Date(inicio).toISOString(), versao: process.env.SMTR_GTFS_VERSION, metrica: await metrica() });
let ciclo = 0;
for (;;) {
  const rodada = Date.now(), resultados = [];
  for (const modal of ["onibus", "brt"] as const) {
    // Two independent collection calls share only PostgreSQL, simulating two instances.
    const r = await Promise.all([coletarSmtr(db, modal), coletarSmtr(db, modal)]);
    resultados.push({ modal, instancias: r });
    if (modal === "onibus") await new Promise(r => setTimeout(r, 1100));
  }
  registrar({ fase: "coleta", ciclo: ciclo++, em: new Date().toISOString(), duracaoMs: Date.now() - rodada, resultados, metrica: await metrica() });
  if (Date.now() >= fim) break;
  const proximo = Math.min(inicio + ciclo * 60_000, fim);
  // Deliberately no retry inside a cycle. Cadence/backoff is controlled by the DB lease.
  await new Promise(r => setTimeout(r, Math.max(0, proximo - Date.now())));
}
registrar({ fase: "fim", em: new Date().toISOString(), duracaoMs: Date.now() - inicio, metrica: await metrica() });

}
main().catch(e => { console.error(e instanceof Error ? e.message : String(e)); process.exitCode = 1; });
