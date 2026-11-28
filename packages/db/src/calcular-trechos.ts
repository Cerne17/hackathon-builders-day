import { createReadStream, readdirSync } from "node:fs";
import { createGunzip } from "node:zlib";
import { parse } from "csv-parse";
import { FAIXA_TODAS, type tracadoVelocidades, type trechoTempos } from "./schema";

import { VELOCIDADE_MAX_MPS } from "./trechos";

const MIN_S = 1;
const MAX_S = 30 * 60;
/** Largest stop gap between two arrivals that we still split over segments. */
const MAX_SALTO = 5;
const RIO_UTC_OFFSET_MIN = -180;
const faixaDe = (t: Date) => {
  const min = (((t.getUTCHours() * 60 + t.getUTCMinutes() + RIO_UTC_OFFSET_MIN) % 1440) + 1440) % 1440;
  return min - (min % 15);
};
const quantil = (sorted: number[], q: number) => {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};

/** History arrival files in a folder, by day (YYYY-MM-DD). */
export function arquivosDeChegadas(pasta: URL | string) {
  const base = typeof pasta === "string" ? pasta : pasta.pathname;
  return readdirSync(base)
    .filter((f) => f.startsWith("chegadas-observadas-") && f.endsWith(".csv.gz"))
    .map((f) => ({ dia: f.slice("chegadas-observadas-".length, -".csv.gz".length), caminho: `${base.replace(/\/$/, "")}/${f}` }));
}

/**
 * Computes typical segment times from observed arrivals (see build-trechos).
 * Pure apart from reading the files, so the evaluation can build them without
 * the day being predicted (no leakage).
 */
export async function calcularTrechos(opts: {
  arquivos: { dia: string; caminho: string }[];
  paradas: { shape_id: string; seq: number; stop_id: string; dist_m: number }[];
}) {
  const seqsDe = new Map<string, number[]>();
  const distDe = new Map<string, number>();
  for (const r of opts.paradas) {
    const k = `${r.shape_id}|${r.stop_id}`;
    seqsDe.set(k, [...(seqsDe.get(k) ?? []), r.seq]);
    distDe.set(`${r.shape_id}|${r.seq}`, r.dist_m);
  }

  const porVolta = new Map<string, { t: number; seq: number }[]>();
  let lidas = 0;
  let semSeq = 0;
  for (const { dia, caminho } of opts.arquivos) {
    const linhas = createReadStream(caminho).pipe(createGunzip()).pipe(parse({ columns: true }));
    for await (const r of linhas as AsyncIterable<Record<string, string>>) {
      lidas++;
      const candidatos = seqsDe.get(`${r.shape_id}|${r.stop_id}`);
      if (!candidatos) {
        semSeq++;
        continue;
      }
      const alvo = Number(r.stop_sequence);
      const seq = candidatos.reduce((a, b) => (Math.abs(b - alvo) < Math.abs(a - alvo) ? b : a));
      const k = `${dia}|${r.id_veiculo}|${r.shape_id}`;
      const lista = porVolta.get(k) ?? [];
      lista.push({ t: Date.parse(r.chegada_observada), seq });
      porVolta.set(k, lista);
    }
  }

  const tempos = new Map<string, number[]>();
  const velocidades = new Map<string, number[]>();
  const push = (m: Map<string, number[]>, k: string, v: number) => {
    const a = m.get(k);
    if (a) a.push(v);
    else m.set(k, [v]);
  };
  const pares = { consecutivos: 0, distribuidos: 0, descartados: 0 };
  for (const [k, passagens] of porVolta) {
    const shape = k.split("|")[2];
    passagens.sort((a, b) => a.t - b.t);
    for (let i = 1; i < passagens.length; i++) {
      const a = passagens[i - 1];
      const b = passagens[i];
      if (b.seq <= a.seq) continue; // new lap or noise
      const dt = (b.t - a.t) / 1000;
      if (dt < MIN_S || dt > MAX_S * (b.seq - a.seq)) continue;
      const faixa = faixaDe(new Date(a.t));
      const dist = (distDe.get(`${shape}|${b.seq}`) ?? 0) - (distDe.get(`${shape}|${a.seq}`) ?? 0);
      // A short GPS window at a circular terminus can look like a whole lap
      // in seconds. It must not become a typical speed for the entire line.
      if (dist > 0 && dist / dt > VELOCIDADE_MAX_MPS) {
        pares.descartados++;
        continue;
      }
      if (dist > 0) {
        push(velocidades, `${shape}|${faixa}`, dist / dt);
        push(velocidades, `${shape}|${FAIXA_TODAS}`, dist / dt);
      }
      const salto = b.seq - a.seq;
      if (salto === 1) {
        push(tempos, `${shape}|${a.seq}|${faixa}`, dt);
        push(tempos, `${shape}|${a.seq}|${FAIXA_TODAS}`, dt);
        pares.consecutivos++;
      } else if (salto <= MAX_SALTO && dist > 0) {
        // Stops skipped between two arrivals (long GPS gap): split the time over
        // the segments in between, proportional to distance, like CHEGADAS.md
        // interpolates arrivals.
        for (let s = a.seq; s < b.seq; s++) {
          const d = (distDe.get(`${shape}|${s + 1}`) ?? 0) - (distDe.get(`${shape}|${s}`) ?? 0);
          if (d <= 0) continue;
          push(tempos, `${shape}|${s}|${faixa}`, (dt * d) / dist);
          push(tempos, `${shape}|${s}|${FAIXA_TODAS}`, (dt * d) / dist);
        }
        pares.distribuidos++;
      } else pares.descartados++;
    }
  }

  const trechos: (typeof trechoTempos.$inferSelect)[] = [...tempos].map(([k, v]) => {
    const [shapeId, seq, faixa] = k.split("|");
    v.sort((a, b) => a - b);
    return {
      shapeId,
      seqDe: Number(seq),
      faixaMin: Number(faixa),
      medianaS: quantil(v, 0.5),
      p10S: quantil(v, 0.1),
      p90S: quantil(v, 0.9),
      n: v.length,
    };
  });
  const vels: (typeof tracadoVelocidades.$inferSelect)[] = [...velocidades].map(([k, v]) => {
    const [shapeId, faixa] = k.split("|");
    v.sort((a, b) => a - b);
    return { shapeId, faixaMin: Number(faixa), medianaMps: quantil(v, 0.5), n: v.length };
  });
  return { trechos, velocidades: vels, lidas, semSeq, pares };
}
