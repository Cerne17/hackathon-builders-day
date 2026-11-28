/**
 * Writes the delivery files `entregas/eventos.csv` and `entregas/decisoes.csv`
 * at the repo root from the database (issue #28).
 *
 *   cd apps/web && vercel env pull .env.local   # Neon credentials
 *   DATABASE_URL=... pnpm --filter @repo/incidentes exportar
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createDb, decisoes, eventos, triagens } from "@repo/db";
import { gerarEntregas } from "../src/exportar";

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error(
      "DATABASE_URL não definida. Rode `vercel env pull .env.local` em apps/web e exporte " +
        "DATABASE_URL antes de `pnpm --filter @repo/incidentes exportar`.",
    );
    process.exit(1);
  }
  const db = createDb();
  const [evs, tris, decs] = await Promise.all([
    db.select().from(eventos),
    db.select().from(triagens),
    db.select().from(decisoes),
  ]);

  const { eventosCsv, decisoesCsv } = gerarEntregas(evs, tris, decs);
  const dir = fileURLToPath(new URL("../../../entregas/", import.meta.url));
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}eventos.csv`, eventosCsv);
  writeFileSync(`${dir}decisoes.csv`, decisoesCsv);

  const linhas = (s: string) => s.trimEnd().split("\n").length - 1;
  console.log(`entregas/eventos.csv: ${linhas(eventosCsv)} eventos`);
  console.log(`entregas/decisoes.csv: ${linhas(decisoesCsv)} decisões`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
