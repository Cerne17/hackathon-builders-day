import { projetar } from "./geo";
import type { RegistroGps } from "./gps";
import { type Rede, type Tracado, faixaLocal } from "./rede";

export type Previsao = {
  /** Predicted arrival (ms, UTC). */
  chegada: number;
  /** Uncertainty band (ms): p10–p90 of the segment times, adjusted. */
  min: number;
  max: number;
  shapeId: string;
  /** Distance left to the stop (m) and stops left. */
  restanteM: number;
  paradasRestantes: number;
  /** Seconds since the last GPS record used. */
  idadeGpsS: number;
  /** Observed pace vs typical (1 = typical, 1.2 = 20% slower). */
  ritmo: number;
};

export type OpcoesMotor = {
  /** Weight of the vehicle's own recent pace in the forecast (0 = ignore). */
  pesoRitmo?: number;
  /** Ignore GPS older than this (s). */
  idadeMaxS?: number;
  /** Boarding queries exclude the last stop occurrence; alighting still needs it. */
  somenteEmbarque?: boolean;
};

const DESVIO_MAX_M = 150;
/** A computed arrival up to this far in the past is "arriving now" (GPS lag); beyond it, the bus passed. */
const PASSOU_TOLERANCIA_MS = 60_000;
/** Window of recent records used to measure the vehicle's pace. */
const JANELA_RITMO_S = 600;

/** Time (s) to go from distance a to b along a shape, using per-segment times. */
function tempoEntre(tr: Tracado, faixa: number, a: number, b: number, campo: "medianaS" | "p10S" | "p90S") {
  const tempos = tr.tempos(faixa);
  let total = 0;
  for (let i = 0; i < tr.paradas.length - 1; i++) {
    const d0 = tr.paradas[i].distM;
    const d1 = tr.paradas[i + 1].distM;
    if (d1 <= a || d0 >= b || d1 <= d0) continue;
    const coberto = Math.min(b, d1) - Math.max(a, d0);
    total += tempos[i][campo] * (coberto / (d1 - d0));
  }
  return total;
}

/** Projects a vehicle's recent records onto its shape, following loops forward. */
function posicoes(tr: Tracado, registros: RegistroGps[]) {
  const out: { t: number; distM: number }[] = [];
  let anterior: number | undefined;
  for (const r of registros) {
    const p = projetar(
      tr.pontos,
      r.lat,
      r.lon,
      anterior === undefined ? undefined : { minM: anterior - 300, maxM: anterior + 5000 },
    );
    if (p.desvioM > DESVIO_MAX_M) continue;
    out.push({ t: r.t, distM: p.distM });
    anterior = p.distM;
  }
  return out;
}

/**
 * Forecasts when a vehicle reaches a stop, from the GPS records available at
 * instant T (callers apply the availability rule). Null when the vehicle has no
 * recent position on a known shape, or the stop is not ahead on it.
 */
export function preverChegada(
  rede: Rede,
  registros: RegistroGps[],
  stopId: string,
  T: number,
  opcoes: OpcoesMotor = {},
): Previsao | null {
  // Default 0: on the five examples the vehicle's recent pace made forecasts worse
  // (weight 0 → 0.5 → 1 lowered every line; see README). Still returned as `ritmo`.
  const pesoRitmo = opcoes.pesoRitmo ?? 0;
  const idadeMaxS = opcoes.idadeMaxS ?? 300;
  const ultimo = registros[registros.length - 1];
  if (!ultimo || (T - ultimo.t) / 1000 > idadeMaxS || !ultimo.shapeId) return null;
  const tr = rede.tracado(ultimo.shapeId);
  if (!tr) return null;

  const recentes = registros.filter((r) => r.shapeId === ultimo.shapeId && ultimo.t - r.t <= JANELA_RITMO_S * 1000);
  const pos = posicoes(tr, recentes);
  const atual = pos[pos.length - 1];
  if (!atual) return null;
  // The latest reading was off the shape (> DESVIO_MAX_M): the bus left the
  // route or turned back. Forecasting from an older on-shape reading would show
  // a bus that is gone as "arriving now" (#62).
  if (atual.t !== ultimo.t) return null;

  const ultimaSeq = tr.paradas.at(-1)!.seq;
  const alvo = tr.paradas.find((p) =>
    p.stopId === stopId && p.distM >= atual.distM - 30 && (!opcoes.somenteEmbarque || p.seq < ultimaSeq),
  );
  if (!alvo) return null;

  const faixa = faixaLocal(T);
  const restanteM = Math.max(0, alvo.distM - atual.distM);
  const base = tempoEntre(tr, faixa, atual.distM, alvo.distM, "medianaS");
  const p10 = tempoEntre(tr, faixa, atual.distM, alvo.distM, "p10S");
  const p90 = tempoEntre(tr, faixa, atual.distM, alvo.distM, "p90S");
  if (![base, p10, p90].every(Number.isFinite)) return null;

  // Vehicle's own pace over the last minutes vs the typical time for that stretch.
  let ritmo = 1;
  const inicio = pos[0];
  const andouM = atual.distM - inicio.distM;
  const levouS = (atual.t - inicio.t) / 1000;
  if (andouM > 300 && levouS > 120) {
    const esperado = tempoEntre(tr, faixa, inicio.distM, atual.distM, "medianaS");
    if (esperado > 0) ritmo = Math.min(1.8, Math.max(0.6, levouS / esperado));
  }
  const fator = 1 + pesoRitmo * (ritmo - 1);

  const calculada = atual.t + base * fator * 1000;
  // Well in the past: the bus should already have passed the stop (#62).
  if (calculada < T - PASSOU_TOLERANCIA_MS) return null;
  const chegada = Math.max(T + 15_000, calculada);
  return {
    chegada,
    min: Math.max(T, atual.t + p10 * fator * 1000),
    max: Math.max(chegada, atual.t + p90 * fator * 1000),
    shapeId: tr.shapeId,
    restanteM,
    paradasRestantes: tr.paradas.filter((p) => p.distM > atual.distM && p.distM <= alvo.distM).length,
    idadeGpsS: Math.round((T - ultimo.t) / 1000),
    ritmo,
  };
}
