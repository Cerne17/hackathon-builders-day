import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { dividirLinhaCsv } from "./csv";
import { escolherViagens, montarGtfs, servicosDeSabado, type Gtfs } from "./gtfs";
import { montarReferencia, type Referencia } from "./referencia";

type Linha = Record<string, string>;

async function* linhasCsv(entrada: NodeJS.ReadableStream): AsyncGenerator<Linha> {
  let cab: string[] | null = null;
  for await (const bruta of createInterface({ input: entrada, crlfDelay: Infinity })) {
    if (!bruta) continue;
    const campos = dividirLinhaCsv(bruta);
    if (!cab) {
      cab = campos.map((c) => c.replace(/^﻿/, ""));
      continue;
    }
    const r: Linha = {};
    for (let i = 0; i < cab.length; i++) r[cab[i]!] = campos[i] ?? "";
    yield r;
  }
}

/** Streams one CSV member of a zip (needs the `unzip` command; offline scripts only). */
export function linhasDoZip(zip: string, membro: string): AsyncGenerator<Linha> {
  const p = spawn("unzip", ["-p", zip, membro], { stdio: ["ignore", "pipe", "inherit"] });
  p.on("error", (e) => {
    throw new Error(`Não consegui rodar unzip para ler ${membro} de ${zip}: ${e.message}`);
  });
  return linhasCsv(p.stdout);
}

async function tudo(g: AsyncGenerator<Linha>, filtro?: (r: Linha) => boolean): Promise<Linha[]> {
  const out: Linha[] = [];
  for await (const r of g) if (!filtro || filtro(r)) out.push(r);
  return out;
}

/** Reads `gtfs_schedule.zip` into the detector's model. Keeps only the stop_times it needs. */
export async function lerGtfs(zip: string): Promise<Gtfs> {
  const [calendar, trips, stops, shapes, frequencies] = await Promise.all([
    tudo(linhasDoZip(zip, "calendar.txt")),
    tudo(linhasDoZip(zip, "trips.txt")),
    tudo(linhasDoZip(zip, "stops.txt")),
    tudo(linhasDoZip(zip, "shapes.txt")),
    tudo(linhasDoZip(zip, "frequencies.txt")),
  ]);
  const rep = new Set([...escolherViagens(trips, servicosDeSabado(calendar)).values()].map((t) => t.trip_id!));
  const stopTimes = await tudo(linhasDoZip(zip, "stop_times.txt"), (r) => rep.has(r.trip_id!));
  return montarGtfs({ calendar, trips, stops, shapes, frequencies, stopTimes });
}

/** Reads `chegadas-observadas-*.csv.gz` files into historical headways. */
export async function lerReferencia(arquivos: string[]): Promise<Referencia> {
  const linhas: Linha[] = [];
  for (const a of arquivos) {
    const entrada = a.endsWith(".gz") ? createReadStream(a).pipe(createGunzip()) : createReadStream(a);
    for await (const r of linhasCsv(entrada)) linhas.push(r);
  }
  return montarReferencia(linhas);
}
