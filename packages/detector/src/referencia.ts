type Linha = Record<string, string>;

/** Typical headways learned from the observed arrivals of past Saturdays. */
export type Referencia = {
  /** Median headway (s) per `shapeId|stopId`. */
  porPonto: Map<string, number>;
  /** Median headway (s) over every stop of the shape. */
  porTracado: Map<string, number>;
  /** How many Saturdays went into it, for the evidence text. */
  dias: number;
};

export const referenciaVazia = (): Referencia => ({ porPonto: new Map(), porTracado: new Map(), dias: 0 });

function mediana(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * Median headway between consecutive vehicles at each stop, from
 * `chegadas-observadas-*.csv` rows (vehicle codes differ across days, so this
 * learns per shape and stop, never per vehicle).
 */
export function montarReferencia(chegadas: Iterable<Linha>, minAmostras = 5): Referencia {
  const passagens = new Map<string, number[]>();
  const dias = new Set<string>();
  for (const r of chegadas) {
    const t = Date.parse(r.chegada_observada!);
    if (!Number.isFinite(t) || !r.shape_id || !r.stop_id) continue;
    const dia = r.chegada_observada!.slice(0, 10);
    dias.add(dia);
    const k = `${dia}|${r.shape_id}|${r.stop_id}`;
    let l = passagens.get(k);
    if (!l) passagens.set(k, (l = []));
    l.push(t);
  }

  const ponto = new Map<string, number[]>();
  const tracado = new Map<string, number[]>();
  for (const [k, ts] of passagens) {
    if (ts.length < 2) continue;
    ts.sort((a, b) => a - b);
    const [, shape, stop] = k.split("|");
    const kp = `${shape}|${stop}`;
    let lp = ponto.get(kp);
    if (!lp) ponto.set(kp, (lp = []));
    let lt = tracado.get(shape!);
    if (!lt) tracado.set(shape!, (lt = []));
    for (let i = 1; i < ts.length; i++) {
      const d = (ts[i]! - ts[i - 1]!) / 1000;
      lp.push(d);
      lt.push(d);
    }
  }

  const porPonto = new Map<string, number>();
  for (const [k, v] of ponto) if (v.length >= minAmostras) porPonto.set(k, mediana(v));
  const porTracado = new Map<string, number>();
  for (const [k, v] of tracado) if (v.length >= minAmostras) porTracado.set(k, mediana(v));
  return { porPonto, porTracado, dias: dias.size };
}

/** Historical median headway at a stop, falling back to the shape's. */
export function intervaloHistoricoS(ref: Referencia, shapeId: string, stopId: string): number | null {
  return ref.porPonto.get(`${shapeId}|${stopId}`) ?? ref.porTracado.get(shapeId) ?? null;
}
