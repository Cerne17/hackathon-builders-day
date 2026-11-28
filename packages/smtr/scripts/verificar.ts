import { readFileSync } from "node:fs";
import { buscarFeed, decodificar } from "../src/index";
import { catalogoDoZip } from "./catalogo";

const caminho = process.argv[2];
if (!caminho) throw new Error("Uso: pnpm --filter @repo/smtr verificar /caminho/gtfs.zip (consulta os feeds públicos, sem escrever no banco)");
const catalogo = catalogoDoZip(readFileSync(caminho));
if (process.env.SMTR_GTFS_VERSION && catalogo.versao !== process.env.SMTR_GTFS_VERSION) throw new Error("Versão do GTFS diferente da configurada");
for (const modal of ["onibus", "brt"] as const) {
  const r = await buscarFeed(modal);
  if (r.status !== 200) throw new Error("Primeira consulta não deveria retornar 304");
  const s = decodificar(r.bytes, modal, Date.now(), catalogo);
  const vinculos: Record<string,number> = {};
  for (const p of s.posicoes) vinculos[p.vinculo] = (vinculos[p.vinculo] ?? 0) + 1;
  console.log(JSON.stringify({ modal, publicadoEm: new Date(s.publicadoEm).toISOString(), versaoGtfs: s.versaoGtfs, veiculos: s.posicoes.length, vinculos, descartes: s.descartes }));
  // Combined budget, including retries, belongs to the collector. This command is bounded.
  if (modal === "onibus") await new Promise(r => setTimeout(r, 1100));
}
