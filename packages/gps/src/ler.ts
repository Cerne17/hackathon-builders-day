import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import type { MinutoGps } from "./tipos";

/**
 * Streams a GPS file (`.jsonl.xz` or `.jsonl.gz`) one minute at a time.
 * Offline only (scripts): `.xz` needs the `xz` command on the PATH.
 */
export async function* lerArquivoGps(caminho: string): AsyncGenerator<MinutoGps> {
  let entrada: NodeJS.ReadableStream;
  if (caminho.endsWith(".xz")) {
    const xz = spawn("xz", ["-dc", caminho], { stdio: ["ignore", "pipe", "inherit"] });
    xz.on("error", (e) => {
      throw new Error(`Não consegui rodar xz para ler ${caminho}: ${e.message}`);
    });
    entrada = xz.stdout;
  } else if (caminho.endsWith(".gz")) {
    entrada = createReadStream(caminho).pipe(createGunzip());
  } else {
    entrada = createReadStream(caminho);
  }

  for await (const linha of createInterface({ input: entrada, crlfDelay: Infinity })) {
    if (linha.trim()) yield JSON.parse(linha) as MinutoGps;
  }
}
