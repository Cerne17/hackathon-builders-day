/**
 * Operator map layers (#25, ADR 0006 rows 4 and 5), as pure functions over a
 * shape's stops, its typical segment times and the vehicles projected on it.
 * Only bus data: slowdown is the buses' own pace, not general traffic, and
 * lack of service is the estimated wait, not passenger demand.
 */

export type TracadoCamada = {
  shapeId: string;
  /** Stops in travel order with distance along the shape (m). */
  paradas: { stopId: string; distM: number }[];
  /** Typical seconds of segment i → i + 1 (median of the history, same slot). */
  medianaS: number[];
  /** Planned headway now (s); null when the line has no planned trip now. */
  intervaloS: number | null;
};

/** A vehicle's recent positions on the shape, oldest first (t in ms, distM along the shape). */
export type TrilhaNoTracado = { idVeiculo: string; posicoes: { t: number; distM: number }[] };

/** Typical seconds to go from distance a to b along the shape, pro rata inside segments. */
export function tempoTipico(tr: TracadoCamada, a: number, b: number) {
  let total = 0;
  for (let i = 0; i < tr.paradas.length - 1; i++) {
    const d0 = tr.paradas[i].distM;
    const d1 = tr.paradas[i + 1].distM;
    if (d1 <= a || d0 >= b || d1 <= d0) continue;
    total += tr.medianaS[i] * ((Math.min(b, d1) - Math.max(a, d0)) / (d1 - d0));
  }
  return total;
}

export type TrechoLento = {
  shapeId: string;
  /** Segment from stop seqDe to seqDe + 1. */
  seqDe: number;
  /** Observed time ÷ typical time (median over the vehicles that crossed it). 1.5 = 50% slower. */
  razao: number;
  veiculos: number;
};

/** Minimum stretch and time a vehicle must cover for its pace to count. */
export const MIN_PERCURSO_M = 300;
export const MIN_PERCURSO_S = 120;

const mediana = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Buses' slowdown per segment: for each vehicle, the time it took over the
 * stretch it covered recently vs the typical time for that stretch, assigned
 * to every segment the stretch overlaps. Vehicles stopped at a terminal or
 * barely moving are skipped (not enough distance).
 */
export function lentidaoPorTrecho(tr: TracadoCamada, trilhas: TrilhaNoTracado[]): TrechoLento[] {
  const porTrecho = new Map<number, number[]>();
  for (const v of trilhas) {
    if (v.posicoes.length < 2) continue;
    const ini = v.posicoes[0];
    const fim = v.posicoes[v.posicoes.length - 1];
    const andouM = fim.distM - ini.distM;
    const levouS = (fim.t - ini.t) / 1000;
    if (andouM < MIN_PERCURSO_M || levouS < MIN_PERCURSO_S) continue;
    const tipico = tempoTipico(tr, ini.distM, fim.distM);
    if (tipico <= 0) continue;
    const razao = levouS / tipico;
    for (let i = 0; i < tr.paradas.length - 1; i++) {
      if (tr.paradas[i + 1].distM <= ini.distM || tr.paradas[i].distM >= fim.distM) continue;
      porTrecho.set(i, [...(porTrecho.get(i) ?? []), razao]);
    }
  }
  return [...porTrecho]
    .map(([seqDe, rs]) => ({ shapeId: tr.shapeId, seqDe, razao: mediana(rs), veiculos: rs.length }))
    .sort((a, b) => a.seqDe - b.seqDe);
}

export type EsperaNoPonto = {
  shapeId: string;
  stopId: string;
  /** Estimated wait (s) for the next bus of this line. */
  esperaS: number;
  /** "veiculo": the nearest bus upstream; "planejado": no bus upstream, next departure from the terminal. */
  fonte: "veiculo" | "planejado";
  intervaloS: number;
  /** esperaS ÷ intervaloS. ≥ 2 = lack of service (a gap twice the planned headway). */
  razao: number;
};

/** A stop lacks service when the estimated wait is at least this many headways. */
export const RAZAO_FALTA_SERVICO = 2;

/**
 * Estimated wait at every stop of a shape from the current vehicle positions.
 * A stop's next bus is the nearest vehicle upstream; without one, the next
 * trip leaves the terminal in half a headway on average. Lines with no
 * planned service now return nothing (no service is not lack of service).
 */
export function esperaPorPonto(tr: TracadoCamada, posicoesM: number[]): EsperaNoPonto[] {
  if (tr.intervaloS === null || tr.paradas.length === 0) return [];
  const h = tr.intervaloS;
  const ordenadas = [...posicoesM].sort((a, b) => a - b);
  const inicio = tr.paradas[0].distM;
  return tr.paradas.map((p) => {
    // Nearest vehicle at or behind the stop (30 m tolerance for GPS noise).
    let atras: number | undefined;
    for (const d of ordenadas) if (d <= p.distM + 30) atras = d;
    const [esperaS, fonte] =
      atras !== undefined
        ? [tempoTipico(tr, atras, p.distM), "veiculo" as const]
        : [h / 2 + tempoTipico(tr, inicio, p.distM), "planejado" as const];
    return { shapeId: tr.shapeId, stopId: p.stopId, esperaS, fonte, intervaloS: h, razao: esperaS / h };
  });
}
