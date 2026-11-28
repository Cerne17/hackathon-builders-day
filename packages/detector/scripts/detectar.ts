/**
 * Runs the event detector over a GPS file, minute by minute, as if the clock
 * were moving. Writes `entregas/eventos.csv` (modelo-eventos.csv format) and,
 * when DATABASE_URL is set, inserts the events into the `eventos` table.
 *
 *   pnpm --filter @repo/detector detectar [--gps arquivo.jsonl.xz] [--dados pasta-mobilidade] [--saida eventos.csv]
 *
 * Env alternatives: DETECTOR_GPS, DETECTOR_DADOS.
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { criarLimpador } from "@repo/gps";
import { lerArquivoGps } from "@repo/gps/ler";
import { criarDetector, diaSemanaNoRio, eventosParaCsv, type Evento } from "../src/index";
import { arquivosDoMesmoDia, lerGtfs, lerReferencia } from "../src/ler";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
// Neon credentials from `vercel env pull` in apps/web, when present.
const envLocal = join(raiz, "apps/web/.env.local");
if (!process.env.DATABASE_URL && existsSync(envLocal)) process.loadEnvFile(envLocal);
const arg = (nome: string) => {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const dados =
  arg("dados") ??
  process.env.DETECTOR_DADOS ??
  join(raiz, "data/builders-day-rio/mobilidade");
// Any day and hours: the GTFS services and the history follow the file's weekday.
const gps = arg("gps") ?? process.env.DETECTOR_GPS ?? join(dados, "caso-principal/gps-sabado-a.jsonl.xz");
const saida = arg("saida") ?? join(raiz, "entregas/eventos.csv");

const t0 = Date.now();
const log = (m: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

log(`GPS: ${gps}`);
const minutos = lerArquivoGps(gps)[Symbol.asyncIterator]();
const primeiro = await minutos.next();
if (primeiro.done) throw new Error(`Arquivo GPS sem registros: ${gps}`);
const diaSemana = diaSemanaNoRio(Date.parse(primeiro.value.minuto_utc));
const NOMES_DIA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
log(`dia dos dados: ${NOMES_DIA[diaSemana]}`);

log(`GTFS: ${join(dados, "referencias/gtfs_schedule.zip")}`);
const gtfs = await lerGtfs(join(dados, "referencias/gtfs_schedule.zip"), diaSemana);
log(`${gtfs.tracados.size} traçados`);

const historico = readdirSync(join(dados, "historico"))
  .filter((f) => f.startsWith("chegadas-observadas-"))
  .map((f) => join(dados, "historico", f));
const referencia = await lerReferencia(arquivosDoMesmoDia(historico, diaSemana));
log(`referência: ${referencia.porPonto.size} pontos, ${referencia.dias} dias`);

const limpador = criarLimpador();
const detector = criarDetector({ gtfs, referencia, fonte: basename(gps) });
async function* todosOsMinutos() {
  yield primeiro.value!;
  for (let m = await minutos.next(); !m.done; m = await minutos.next()) yield m.value;
}
for await (const minuto of todosOsMinutos()) {
  for (const r of minuto.registros) {
    const p = limpador.processar(r, minuto.minuto_utc);
    if (typeof p !== "string") detector.adicionar(p);
  }
  // Records received in minute M are available from M + 1 min on.
  detector.avancar(Date.parse(minuto.minuto_utc) + 60_000);
}
const eventos = detector.eventos();
log(`limpeza: ${JSON.stringify(limpador.contagem)}`);

const porTipo = new Map<string, number>();
for (const e of eventos) porTipo.set(e.tipo, (porTipo.get(e.tipo) ?? 0) + 1);
console.log(`\n${eventos.length} eventos`);
for (const [tipo, n] of [...porTipo].sort()) console.log(`  ${tipo.padEnd(16)} ${n}`);

mkdirSync(dirname(saida), { recursive: true });
writeFileSync(saida, eventosParaCsv(eventos));
log(`gravado ${saida}`);

if (process.env.DATABASE_URL) await gravarNoBanco(eventos);
else log("DATABASE_URL ausente: banco não atualizado");

async function gravarNoBanco(lista: Evento[]) {
  const { createDb, eventos: tabela } = await import("@repo/db");
  const db = createDb();
  const LOTE = 500;
  for (let i = 0; i < lista.length; i += LOTE) {
    const lote = lista.slice(i, i + LOTE).map((e) => ({
      idEvento: e.idEvento,
      detectadoEm: new Date(e.detectadoEm),
      tipo: e.tipo,
      servico: e.servico,
      idVeiculo: e.idVeiculo,
      stopId: e.stopId,
      descricao: e.descricao,
      evidencia: e.evidencia,
      confianca: e.confianca,
      modeloDetector: e.modeloDetector,
    }));
    await db.insert(tabela).values(lote).onConflictDoNothing();
  }
  log(`${lista.length} eventos enviados ao banco (repetidos ignorados)`);
}
