/**
 * Fills a forecast request file (pedidos-de-previsao.csv) in the delivery format.
 *
 *   pnpm --filter @repo/eta prever --gps a.jsonl.xz [b.jsonl.xz] --pedidos p.csv --saida out.csv [--peso 0.5]
 *
 * Every request gets an answer: the shape-based engine first, then the
 * official baseline idea (1.3 × straight line ÷ recent speed), then 1.3 min per
 * stop ahead as last resort. A blank counts as an error in the judges' score.
 */
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { parse } from "csv-parse";
import { createDb, gtfsStops } from "@repo/db";
import { type Rede, carregarRede, disponiveisEm, distanciaM, lerGps, preverChegada } from "../src/index";

const localEnv = new URL("../../../apps/web/.env.local", import.meta.url);
if (!process.env.DATABASE_URL && existsSync(localEnv)) process.loadEnvFile(localEnv);

function args() {
  const a = process.argv.slice(2);
  const get = (k: string) => {
    const i = a.indexOf(k);
    if (i < 0) return [];
    const out: string[] = [];
    for (let j = i + 1; j < a.length && !a[j].startsWith("--"); j++) out.push(a[j]);
    return out;
  };
  return { gps: get("--gps"), pedidos: get("--pedidos")[0], saida: get("--saida")[0], peso: Number(get("--peso")[0] ?? 0) };
}

export async function prever(opts: { gps: string[]; pedidos: string; saida: string; peso: number; rede?: Rede }) {
  const db = createDb();
  const [rede, trilhas, pontos] = await Promise.all([
    opts.rede ?? carregarRede(db),
    lerGps(opts.gps),
    db.select({ id: gtfsStops.stopId, lat: gtfsStops.lat, lon: gtfsStops.lon }).from(gtfsStops),
  ]);
  const ponto = new Map(pontos.map((p) => [p.id, p]));
  const iso = (ms: number) => new Date(Math.round(ms / 1000) * 1000).toISOString().replace(".000Z", "Z");

  const out = createWriteStream(opts.saida);
  out.write("feita_em,id_veiculo,stop_id,chegada_prevista\n");
  const conta = { motor: 0, linhaReta: 0, ultimoRecurso: 0 };
  const cache = new Map<string, ReturnType<typeof disponiveisEm>>();
  for await (const p of createReadStream(opts.pedidos).pipe(parse({ columns: true, bom: true })) as AsyncIterable<
    Record<string, string>
  >) {
    const T = Date.parse(p.feita_em);
    const chave = `${p.id_veiculo}|${T}`;
    let regs = cache.get(chave);
    if (!regs) {
      regs = disponiveisEm(trilhas.get(p.id_veiculo) ?? [], T);
      cache.set(chave, regs);
    }
    let chegada: number | undefined;
    const prev = preverChegada(rede, regs, p.stop_id, T, { pesoRitmo: opts.peso });
    if (prev) {
      chegada = prev.chegada;
      conta.motor++;
    } else {
      const ult = regs[regs.length - 1];
      const alvo = ponto.get(p.stop_id);
      if (ult && alvo && T - ult.t <= 300_000) {
        const antes = regs.find((r) => r.t >= ult.t - 300_000) ?? ult;
        const dt = (ult.t - antes.t) / 1000;
        const v = Math.min(40 / 3.6, Math.max(8 / 3.6, dt > 0 ? distanciaM(antes.lat, antes.lon, ult.lat, ult.lon) / dt : 0));
        chegada = Math.max(T, ult.t + (1.3 * distanciaM(ult.lat, ult.lon, alvo.lat, alvo.lon) * 1000) / v);
        conta.linhaReta++;
      } else {
        chegada = T + 6 * 60_000;
        conta.ultimoRecurso++;
      }
    }
    out.write(`${p.feita_em},${p.id_veiculo},${p.stop_id},${iso(chegada)}\n`);
  }
  await new Promise((r) => out.end(r));
  return conta;
}

if (process.argv[1]?.endsWith("prever.ts")) {
  const a = args();
  if (!a.gps.length || !a.pedidos || !a.saida) throw new Error("Use: --gps <files…> --pedidos <csv> --saida <csv>");
  console.log(await prever(a));
}
