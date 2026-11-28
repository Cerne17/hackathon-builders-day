import { existsSync } from "node:fs";
import { createDb } from "@repo/db";
import { coletarSmtr } from "../lib/coleta-smtr";
async function main() {
const env = new URL("../.env.local", import.meta.url);
if (!process.env.DATABASE_URL && existsSync(env)) process.loadEnvFile(env);
const db = createDb();
let parar = false;
process.on("SIGTERM", () => { parar = true; }); process.on("SIGINT", () => { parar = true; });
// Dedicated supervised process. No daemon loop is added to a Vercel request.
while (!parar) {
  for (const modal of ["onibus", "brt"] as const) {
    try { console.log(JSON.stringify({ modal, ...await coletarSmtr(db, modal) })); }
    catch (e) { console.error(JSON.stringify({ modal, erro: e instanceof Error ? e.message : String(e) })); }
    await new Promise(r => setTimeout(r, 1100));
  }
  if (process.argv.includes("--uma-vez")) break;
  // Wake frequently so SIGTERM exits quickly; the DB lease enforces 30 s/backoff.
  for (let i = 0; i < 5 && !parar; i++) await new Promise(r => setTimeout(r, 1000));
}

}
main().catch(e => { console.error(e instanceof Error ? e.message : String(e)); process.exitCode = 1; });
