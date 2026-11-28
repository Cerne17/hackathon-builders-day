/**
 * Builds typical segment times from the observed arrivals of the history
 * Saturdays (data/…/historico/chegadas-observadas-*.csv.gz) into
 * `trecho_tempos` and `tracado_velocidades`.
 *
 *   pnpm trechos:build        (after gtfs:load)
 *
 * A segment is consecutive stops seq → seq + 1 of a shape. Its time is the
 * difference between the vehicle's observed arrivals at both stops, so it
 * includes the dwell at the first stop. Slots are 15 minutes of Rio local time.
 */
import { createReadStream, existsSync, readdirSync } from "node:fs";
import { createGunzip } from "node:zlib";
import { parse } from "csv-parse";
import { FAIXA_TODAS, createDb, sql, tracadoVelocidades, trechoTempos } from "../src/index";

const localEnv = new URL("../../../apps/web/.env.local", import.meta.url);
if (!process.env.DATABASE_URL && existsSync(localEnv)) process.loadEnvFile(localEnv);

const HIST = new URL("../../../data/builders-day-rio/mobilidade/historico/", import.meta.url);
const arquivos = readdirSync(HIST).filter((f) => f.startsWith("chegadas-observadas-") && f.endsWith(".csv.gz"));
if (!arquivos.length) throw new Error("No history arrivals found. Run `pnpm data:fetch` first.");

const MIN_S = 1;
const MAX_S = 30 * 60;
/** Largest stop gap between two arrivals that we still split over segments. */
const MAX_SALTO = 5;
const RIO_UTC_OFFSET_MIN = -180;
const faixaDe = (t: Date) => {
  const min = (((t.getUTCHours() * 60 + t.getUTCMinutes() + RIO_UTC_OFFSET_MIN) % 1440) + 1440) % 1440;
  return min - (min % 15);
};

const db = createDb();
const seqRows = (await db.execute(sql`select shape_id, seq, stop_id, dist_m from gtfs_shape_stops`)).rows as {
  shape_id: string;
  seq: number;
  stop_id: string;
  dist_m: number;
}[];
// (shape, stop) → candidate seqs (a stop can repeat on circular shapes); (shape, seq) → distance.
const seqsDe = new Map<string, number[]>();
const distDe = new Map<string, number>();
for (const r of seqRows) {
  const k = `${r.shape_id}|${r.stop_id}`;
  seqsDe.set(k, [...(seqsDe.get(k) ?? []), r.seq]);
  distDe.set(`${r.shape_id}|${r.seq}`, r.dist_m);
}

type Passagem = { t: number; seq: number };
const porVolta = new Map<string, Passagem[]>();
let lidas = 0;
let semSeq = 0;
for (const arquivo of arquivos) {
  const dia = arquivo.slice("chegadas-observadas-".length, -".csv.gz".length);
  const linhas = createReadStream(new URL(arquivo, HIST)).pipe(createGunzip()).pipe(parse({ columns: true }));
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

const tempos = new Map<string, number[]>(); // shape|seq|faixa → seconds
const velocidades = new Map<string, number[]>(); // shape|faixa → m/s
const push = <K>(m: Map<K, number[]>, k: K, v: number) => {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
};
let consecutivos = 0;
let distribuidos = 0;
let descartados = 0;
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
    if (dist > 0) {
      push(velocidades, `${shape}|${faixa}`, dist / dt);
      push(velocidades, `${shape}|${FAIXA_TODAS}`, dist / dt);
    }
    const salto = b.seq - a.seq;
    if (salto === 1) {
      push(tempos, `${shape}|${a.seq}|${faixa}`, dt);
      push(tempos, `${shape}|${a.seq}|${FAIXA_TODAS}`, dt);
      consecutivos++;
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
      distribuidos++;
    } else descartados++;
  }
}

const quantil = (sorted: number[], q: number) => {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};
const trechoRows = [...tempos].map(([k, v]) => {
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
const velRows = [...velocidades].map(([k, v]) => {
  const [shapeId, faixa] = k.split("|");
  v.sort((a, b) => a - b);
  return { shapeId, faixaMin: Number(faixa), medianaMps: quantil(v, 0.5), n: v.length };
});

console.log(
  `${lidas} chegadas lidas (${arquivos.length} sábados), ${semSeq} sem traçado/ponto carregado; ` +
    `${trechoRows.length} linhas de trecho, ${velRows.length} de velocidade; ` +
    `pares: ${consecutivos} consecutivos, ${distribuidos} com pontos pulados (≤ ${MAX_SALTO}), ${descartados} descartados`,
);

await db.execute(sql`truncate trecho_tempos, tracado_velocidades`);
for (let i = 0; i < trechoRows.length; i += 2000) await db.insert(trechoTempos).values(trechoRows.slice(i, i + 2000));
for (let i = 0; i < velRows.length; i += 2000) await db.insert(tracadoVelocidades).values(velRows.slice(i, i + 2000));
console.log("trecho_tempos and tracado_velocidades loaded.");
