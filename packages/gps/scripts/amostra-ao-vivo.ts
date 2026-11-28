/**
 * Opt-in: reads the SMTR live feeds once, links them to the event GTFS and
 * prints the outcome counts. Hits the internet; never part of `pnpm test`.
 *
 *   pnpm realtime:amostra
 *   FEED_ONIBUS=onibus.pb FEED_BRT=brt.pb pnpm realtime:amostra   # saved responses
 *   GTFS_ARQUIVO=gtfs.zip pnpm realtime:amostra                   # other GTFS
 *
 * Counts are a dated sample, not an SLA. A shape match measures compatibility
 * with the planned network, not ETA accuracy.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { unzipSync } from "fflate";
import {
  catalogoDeLinhasGtfs,
  criarIndiceGtfs,
  lerFeedAoVivo,
  normalizarFeed,
  vincularTodos,
  type FonteAoVivo,
  type LeituraFeed,
} from "../src/index";

const ZIP = process.env.GTFS_ARQUIVO
  ? process.env.GTFS_ARQUIVO
  : new URL("../../../data/builders-day-rio/mobilidade/referencias/gtfs_schedule.zip", import.meta.url).pathname;
if (!existsSync(ZIP)) throw new Error(`GTFS não encontrado em ${ZIP}. Rode \`pnpm data:fetch\`.`);

const zip = readFileSync(ZIP);
const versao = createHash("sha256").update(zip).digest("hex").slice(0, 16);
const nomes = new Set(["routes.txt", "trips.txt", "shapes.txt"]);
const arquivos = unzipSync(zip, { filter: ({ name }) => nomes.has(name) });
const ler = (nome: string): Record<string, string>[] =>
  parse(Buffer.from(arquivos[nome]), { columns: true, bom: true, skip_empty_lines: true, relax_column_count: true });
const catalogo = catalogoDeLinhasGtfs(versao, { trips: ler("trips.txt"), routes: ler("routes.txt"), shapes: ler("shapes.txt") });
const indice = criarIndiceGtfs(catalogo);
console.log(`GTFS ${versao}: ${indice.viagemPorId.size} viagens, ${indice.tracados.size} traçados`);

const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : "-");
const mediana = (xs: number[]) => {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.floor(o.length / 2)];
};

async function leitura(fonte: FonteAoVivo): Promise<LeituraFeed> {
  const arquivo = process.env[fonte === "onibus" ? "FEED_ONIBUS" : "FEED_BRT"];
  if (arquivo) return normalizarFeed(new Uint8Array(readFileSync(arquivo)), { fonte, recebidoEm: Date.now() });
  return lerFeedAoVivo({ fonte, fetch, agora: Date.now });
}

for (const fonte of ["onibus", "brt"] as const) {
  const r = await leitura(fonte);
  console.log(`\n== ${fonte}`);
  if (!r.ok) {
    console.log(`falha: ${r.erro} (${r.detalhe})`);
    continue;
  }
  const idades = r.posicoes.flatMap((p) => (p.observadoEm ? [(r.recebidoEm - p.observadoEm) / 1000] : []));
  console.log(
    `publicado ${r.publicadoEm ? new Date(r.publicadoEm).toISOString() : "?"}, ` +
      `${r.posicoes.length} veículos, idade mediana ${mediana(idades)?.toFixed(0) ?? "?"} s`,
  );
  console.log("descartes:", r.contagem);
  const { contagem } = vincularTodos(r.posicoes, indice);
  const total = r.posicoes.length;
  for (const [estado, n] of Object.entries(contagem)) console.log(`  ${estado.padEnd(20)} ${String(n).padStart(5)}  ${pct(n, total)}`);
  console.log(`  vinculados            ${pct(contagem.trip + contagem.linha_sentido, total)}`);
}
