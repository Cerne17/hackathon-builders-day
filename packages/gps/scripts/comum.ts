import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { contagemDeVinculos, criarLimpador, criarReplay, motivoVinculoInvalido, type Snapshot, type TracadoGps } from "../src/index";
import { lerArquivoGps } from "../src/ler";

const raiz = fileURLToPath(new URL("../../../", import.meta.url));

/** Saturday A of the main case, fetched by `pnpm data:fetch`. */
export const GPS_SABADO_A =
  process.env.GPS_ARQUIVO ?? `${raiz}data/builders-day-rio/mobilidade/caso-principal/gps-sabado-a.jsonl.xz`;

/** Loads Neon credentials from apps/web/.env.local when present (`vercel env pull`). */
export function carregarEnvLocal() {
  const env = `${raiz}apps/web/.env.local`;
  if (process.env.DATABASE_URL === undefined && existsSync(env)) process.loadEnvFile(env);
}

/**
 * Reads a GPS file and yields one snapshot per minute boundary, from the end
 * of the first minute to the end of the last (14:10Z for Saturday A, the
 * instant of the prediction requests).
 */
export async function* snapshotsDoArquivo(caminho: string, tracados: ReadonlyMap<string, TracadoGps>) {
  const limpador = criarLimpador();
  const replay = criarReplay();
  const vinculos = contagemDeVinculos();
  let ultimoMinuto: number | null = null;
  for await (const m of lerArquivoGps(caminho)) {
    const t = Date.parse(m.minuto_utc);
    if (ultimoMinuto !== null) yield replay.snapshot(t) satisfies Snapshot;
    for (const reg of m.registros) {
      const p = limpador.processar(reg, m.minuto_utc);
      if (typeof p === "string") continue;
      if (p.shapeId !== null) {
        const motivo = motivoVinculoInvalido(p, tracados.get(p.shapeId));
        if (motivo) {
          vinculos[motivo]++;
          p.shapeId = null;
        }
      }
      replay.adicionar(p);
    }
    ultimoMinuto = t;
  }
  if (ultimoMinuto !== null) yield replay.snapshot(ultimoMinuto + 60_000);
  return { limpeza: limpador.contagem, vinculos };
}
