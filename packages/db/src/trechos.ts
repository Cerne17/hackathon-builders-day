import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "./index";
import { FAIXA_TODAS, gtfsShapeStops, tracadoVelocidades, trechoTempos } from "./schema";

/** Minimum observations to trust a slot-specific segment time. */
export const MIN_N_FAIXA = 3;
/** Minimum observations to trust an all-slots segment time. */
export const MIN_N_TODAS = 2;

export type FonteTempo = "faixa" | "todas" | "velocidade_tracado" | "velocidade_rede";

export type TempoTrecho = {
  /** Segment from stop seqDe to seqDe + 1. */
  seqDe: number;
  distM: number;
  medianaS: number;
  p10S: number;
  p90S: number;
  n: number;
  /** Which fallback level produced the value, best first. */
  fonte: FonteTempo;
};

let velocidadeRedeMps: number | undefined;

/** Median speed over the whole network (all shapes, all slots). Cached per instance. */
async function velocidadeRede(db: Db) {
  if (velocidadeRedeMps === undefined) {
    const r = await db.execute(
      sql`select percentile_cont(0.5) within group (order by mediana_mps) as v from tracado_velocidades where faixa_min = ${FAIXA_TODAS}`,
    );
    velocidadeRedeMps = Number((r.rows[0] as { v: number }).v);
  }
  return velocidadeRedeMps;
}

/** 15-minute slot start, in minutes since local midnight. */
export const faixaDoMinuto = (minutosDoDia: number) => minutosDoDia - (minutosDoDia % 15);

/**
 * Typical time of every segment of a shape at a time slot. Falls back, per
 * segment: slot median (n ≥ 3) → all-slots median (n ≥ 2) → shape speed ×
 * distance → network speed × distance. Every segment gets a value.
 */
export async function temposDoTracado(
  db: Db,
  { shapeId, minutosDoDia }: { shapeId: string; minutosDoDia: number },
): Promise<TempoTrecho[]> {
  const faixa = faixaDoMinuto(minutosDoDia);
  const [paradas, tempos, vels] = await Promise.all([
    db
      .select({ seq: gtfsShapeStops.seq, distM: gtfsShapeStops.distM })
      .from(gtfsShapeStops)
      .where(eq(gtfsShapeStops.shapeId, shapeId))
      .orderBy(asc(gtfsShapeStops.seq)),
    db
      .select()
      .from(trechoTempos)
      .where(and(eq(trechoTempos.shapeId, shapeId), inArray(trechoTempos.faixaMin, [faixa, FAIXA_TODAS]))),
    db
      .select()
      .from(tracadoVelocidades)
      .where(and(eq(tracadoVelocidades.shapeId, shapeId), inArray(tracadoVelocidades.faixaMin, [faixa, FAIXA_TODAS]))),
  ]);

  const porChave = new Map(tempos.map((t) => [`${t.seqDe}|${t.faixaMin}`, t]));
  const vel =
    vels.find((v) => v.faixaMin === faixa && v.n >= MIN_N_FAIXA)?.medianaMps ??
    vels.find((v) => v.faixaMin === FAIXA_TODAS)?.medianaMps;
  const redeMps = await velocidadeRede(db);

  const out: TempoTrecho[] = [];
  for (let i = 0; i < paradas.length - 1; i++) {
    const seqDe = paradas[i].seq;
    const distM = Math.max(0, paradas[i + 1].distM - paradas[i].distM);
    const naFaixa = porChave.get(`${seqDe}|${faixa}`);
    const todas = porChave.get(`${seqDe}|${FAIXA_TODAS}`);
    if (naFaixa && naFaixa.n >= MIN_N_FAIXA) out.push({ seqDe, distM, ...pick(naFaixa), fonte: "faixa" });
    else if (todas && todas.n >= MIN_N_TODAS) out.push({ seqDe, distM, ...pick(todas), fonte: "todas" });
    else {
      const mps = vel ?? redeMps;
      const s = distM / mps;
      // Without observations, widen the band: ±40% around the estimate.
      out.push({ seqDe, distM, medianaS: s, p10S: s * 0.6, p90S: s * 1.4, n: 0, fonte: vel ? "velocidade_tracado" : "velocidade_rede" });
    }
  }
  return out;
}

const pick = (t: typeof trechoTempos.$inferSelect) => ({ medianaS: t.medianaS, p10S: t.p10S, p90S: t.p90S, n: t.n });
