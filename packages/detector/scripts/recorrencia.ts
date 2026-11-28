/**
 * Runs the rule detector over every available Saturday (3 history days +
 * Saturday A and B) and stores the events in `recorrencia_eventos` for the
 * recurrence report (#61, ADR 0006 row 9). Each history day is compared with
 * the reference built from the *other* history days, so a day never explains
 * itself.
 *
 *   pnpm --filter @repo/detector recorrencia [--dados pasta-mobilidade]
 */
import { existsSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createDb, eq, recorrenciaEventos } from "@repo/db";
import { criarLimpador } from "@repo/gps";
import { lerArquivoGps } from "@repo/gps/ler";
import { criarDetector, type Evento } from "../src/index";
import { lerGtfs, lerReferencia } from "../src/ler";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const envLocal = join(raiz, "apps/web/.env.local");
if (!process.env.DATABASE_URL && existsSync(envLocal)) process.loadEnvFile(envLocal);
const i = process.argv.indexOf("--dados");
const dados = (i >= 0 ? process.argv[i + 1] : undefined) ?? process.env.DETECTOR_DADOS ?? join(raiz, "data/builders-day-rio/mobilidade");

const t0 = Date.now();
const log = (m: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

const pastaHist = join(dados, "historico");
const chegadas = readdirSync(pastaHist).filter((f) => f.startsWith("chegadas-observadas-")).map((f) => join(pastaHist, f));
const dias = [
  ...readdirSync(pastaHist)
    .filter((f) => f.startsWith("gps-"))
    .map((f) => ({ gps: join(pastaHist, f), dataArquivo: f.slice(4, 14) as string | null })),
  { gps: join(dados, "caso-principal/gps-sabado-a.jsonl.xz"), dataArquivo: null },
  { gps: join(dados, "caso-principal/gps-sabado-b.jsonl.xz"), dataArquivo: null },
].filter((d) => existsSync(d.gps));

const gtfs = await lerGtfs(join(dados, "referencias/gtfs_schedule.zip"));
log(`${gtfs.tracados.size} traçados, ${dias.length} sábados`);

const db = createDb();
/** Local (UTC−3) date of an instant. */
const diaLocal = (ms: number) => new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);

for (const d of dias) {
  const outros = d.dataArquivo ? chegadas.filter((c) => !c.includes(d.dataArquivo!)) : chegadas;
  const referencia = await lerReferencia(outros);
  const limpador = criarLimpador();
  const detector = criarDetector({ gtfs, referencia, fonte: basename(d.gps) });
  let primeiro: number | undefined;
  for await (const minuto of lerArquivoGps(d.gps)) {
    primeiro ??= Date.parse(minuto.minuto_utc);
    for (const r of minuto.registros) {
      const p = limpador.processar(r, minuto.minuto_utc);
      if (typeof p !== "string") detector.adicionar(p);
    }
    detector.avancar(Date.parse(minuto.minuto_utc) + 60_000);
  }
  const eventos: Evento[] = detector.eventos();
  const dia = d.dataArquivo ?? diaLocal(primeiro ?? Date.now());
  await db.delete(recorrenciaEventos).where(eq(recorrenciaEventos.dia, dia));
  for (let k = 0; k < eventos.length; k += 500)
    await db.insert(recorrenciaEventos).values(
      eventos.slice(k, k + 500).map((e) => ({
        dia,
        idEvento: e.idEvento,
        detectadoEm: new Date(e.detectadoEm),
        tipo: e.tipo,
        servico: e.servico,
        stopId: e.stopId,
        confianca: e.confianca,
      })),
    );
  log(`${dia}: ${eventos.length} eventos (referência de ${referencia.dias} sábados)`);
}
