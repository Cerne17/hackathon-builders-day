/**
 * Writes the delivery files `entregas/eventos.csv` and `entregas/decisoes.csv`
 * at the repo root from the database (issue #28).
 *
 *   cd apps/web && vercel env pull .env.local   # Neon credentials
 *   DATABASE_URL=... pnpm --filter @repo/incidentes exportar
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createDb, decisoes, eq, eventos, sql, triagens } from "@repo/db";
import { COLUNAS_ACOES, gerarCsv, gerarEntregas, linhasAcoes } from "../src/exportar";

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
    db.select().from(eventos).where(eq(eventos.fonte, "demonstracao")),
    db.select().from(triagens),
    db.select().from(decisoes),
  ]);

  // The decision route records "notify the bus company" in the triage run's
  // human step (agent_steps), not in `decisoes`.
  const notificadas = new Set(
    (
      await db.execute(sql`
        select distinct t.id from agent_steps s join triagens t on t.run_id = s.run_id
        where s.kind = 'human' and jsonb_typeof(s.payload->'notificacaoOperadora') = 'object'`)
    ).rows.map((r) => (r as { id: string }).id),
  );

  const ids = new Set(evs.map(e => e.idEvento));
  const triagensDemo = tris.filter(t => ids.has(t.idEvento));
  const idsTriagens = new Set(triagensDemo.map(t => t.id));
  const decisoesDemo = decs.filter(d => idsTriagens.has(d.triagemId));
  const { eventosCsv, decisoesCsv } = gerarEntregas(evs, triagensDemo, decisoesDemo);
  const acoesCsv = gerarCsv(COLUNAS_ACOES, linhasAcoes(triagensDemo, decisoesDemo, notificadas));
  const dir = fileURLToPath(new URL("../../../entregas/", import.meta.url));
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}eventos.csv`, eventosCsv);
  writeFileSync(`${dir}decisoes.csv`, decisoesCsv);
  writeFileSync(`${dir}acoes-operador.csv`, acoesCsv);

  const linhas = (s: string) => s.trimEnd().split("\n").length - 1;
  console.log(`entregas/eventos.csv: ${linhas(eventosCsv)} eventos`);
  console.log(`entregas/decisoes.csv: ${linhas(decisoesCsv)} decisões`);
  console.log(`entregas/acoes-operador.csv: ${linhas(acoesCsv)} ações além da decisão`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
