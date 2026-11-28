import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import readline from "node:readline";
import type { Readable } from "node:stream";
import { createGunzip } from "node:zlib";

export type RegistroGps = {
  /** Position time reported by the vehicle (ms). */
  t: number;
  /** Minute the SMTR server received it (ms). Availability rule uses it. */
  minuto: number;
  lat: number;
  lon: number;
  shapeId: string | null;
  servico: string | null;
};

/**
 * Reads GPS files (.jsonl.gz, .jsonl.xz or .jsonl) into per-vehicle tracks
 * sorted by time. Drops wrong clocks and stale resends (like the official
 * baseline), duplicates, and positions outside Rio.
 */
export async function lerGps(caminhos: string[]): Promise<Map<string, RegistroGps[]>> {
  const trilhas = new Map<string, RegistroGps[]>();
  for (const caminho of caminhos) {
    let entrada: Readable;
    if (caminho.endsWith(".xz")) entrada = spawn("xz", ["-dc", caminho]).stdout;
    else if (caminho.endsWith(".gz")) entrada = createReadStream(caminho).pipe(createGunzip());
    else entrada = createReadStream(caminho);
    for await (const linha of readline.createInterface({ input: entrada })) {
      if (!linha) continue;
      const obj = JSON.parse(linha) as { minuto_utc: string; registros: Record<string, unknown>[] };
      const minuto = Date.parse(obj.minuto_utc);
      for (const r of obj.registros) {
        const lat = r.latitude as number | null;
        const lon = r.longitude as number | null;
        if (lat == null || lon == null || !r.datetime) continue;
        if (lat < -23.1 || lat > -22.7 || lon < -43.8 || lon > -43.1) continue;
        const t = Date.parse(r.datetime as string);
        if (t < minuto - 600_000 || t > minuto + 120_000) continue;
        const v = r.id_veiculo as string;
        const lista = trilhas.get(v) ?? [];
        lista.push({
          t,
          minuto,
          lat,
          lon,
          shapeId: (r.shape_id as string) || null,
          servico: (r.servico as string) || null,
        });
        trilhas.set(v, lista);
      }
    }
  }
  for (const lista of trilhas.values()) {
    lista.sort((a, b) => a.t - b.t);
    for (let i = lista.length - 1; i > 0; i--) if (lista[i].t === lista[i - 1].t) lista.splice(i, 1);
  }
  return trilhas;
}

/** Records available at instant T: observed before T and received in a minute before T. */
export function disponiveisEm(trilha: RegistroGps[], T: number): RegistroGps[] {
  let fim = trilha.length;
  while (fim > 0 && trilha[fim - 1].t >= T) fim--;
  return trilha.slice(0, fim).filter((r) => r.minuto < T);
}
