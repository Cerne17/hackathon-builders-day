/**
 * How a bus icon moves between two GPS readings on the operator map: along
 * its line's shape when both readings sit on it, so it follows the streets;
 * a short straight step for small moves off the shape; otherwise a jump,
 * never a glide across blocks. Pure geometry in [lon, lat], meters locally.
 */

export type Coord = [number, number];
export type Tracado = { coords: Coord[]; acum: number[] };

/** A reading farther than this from the shape is not on it. */
export const DESVIO_MAX_M = 150;
/** Longest stretch followed along the shape between two readings. */
export const AVANCO_MAX_M = 3000;
/** Off the shape, moves up to this length glide straight; longer ones jump. */
export const RETA_MAX_M = 200;
/** GPS noise: a reading slightly behind the previous one still counts as forward. */
const RECUO_M = 50;

const M_POR_GRAU = 111_320;
const escala = (lat: number) => Math.cos((lat * Math.PI) / 180);

export function distanciaM(a: Coord, b: Coord) {
  const k = escala((a[1] + b[1]) / 2);
  return Math.hypot((b[0] - a[0]) * k * M_POR_GRAU, (b[1] - a[1]) * M_POR_GRAU);
}

export function prepararTracado(coords: Coord[]): Tracado {
  const acum = [0];
  for (let i = 1; i < coords.length; i++) acum.push(acum[i - 1] + distanciaM(coords[i - 1], coords[i]));
  return { coords, acum };
}

/** Closest point of the shape to p, optionally only between two distances along it. */
export function projetar(tr: Tracado, p: Coord, faixa?: { minM: number; maxM: number }) {
  let melhor = { distM: 0, desvioM: Infinity };
  const k = escala(p[1]);
  for (let i = 0; i < tr.coords.length - 1; i++) {
    if (faixa && (tr.acum[i + 1] < faixa.minM || tr.acum[i] > faixa.maxM)) continue;
    const [a, b] = [tr.coords[i], tr.coords[i + 1]];
    const ax = (a[0] - p[0]) * k;
    const ay = a[1] - p[1];
    const bx = (b[0] - p[0]) * k;
    const by = b[1] - p[1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const segM = tr.acum[i + 1] - tr.acum[i];
    // Only the part of the segment inside the window counts.
    const uMin = faixa && segM ? Math.max(0, (faixa.minM - tr.acum[i]) / segM) : 0;
    const uMax = faixa && segM ? Math.min(1, (faixa.maxM - tr.acum[i]) / segM) : 1;
    const u = len2 ? Math.min(uMax, Math.max(uMin, -(ax * dx + ay * dy) / len2)) : uMin;
    const desvioM = Math.hypot(ax + u * dx, ay + u * dy) * M_POR_GRAU;
    const distM = tr.acum[i] + u * segM;
    if (desvioM < melhor.desvioM) melhor = { distM, desvioM };
  }
  return melhor;
}

export function pontoNaDistancia(tr: Tracado, d: number): Coord {
  const { coords, acum } = tr;
  if (d <= 0) return coords[0];
  if (d >= acum[acum.length - 1]) return coords[coords.length - 1];
  let lo = 0;
  let hi = acum.length - 1;
  while (hi - lo > 1) {
    const meio = (lo + hi) >> 1;
    if (acum[meio] <= d) lo = meio;
    else hi = meio;
  }
  const u = (d - acum[lo]) / (acum[hi] - acum[lo] || 1);
  return [coords[lo][0] + u * (coords[hi][0] - coords[lo][0]), coords[lo][1] + u * (coords[hi][1] - coords[lo][1])];
}

const somar = (a: Coord, b: Coord, s = 1): Coord => [a[0] + s * b[0], a[1] + s * b[1]];

type Movimento = (k: number) => Coord;

/** The move along one shape, or null when the shape does not carry both readings forward. */
function pelaVia(de: Coord, para: Coord, tr: Tracado): Movimento | null {
  if (tr.coords.length < 2) return null;
  const a = projetar(tr, de);
  if (a.desvioM > DESVIO_MAX_M) return null;
  const b = projetar(tr, para, { minM: a.distM - RECUO_M, maxM: a.distM + AVANCO_MAX_M });
  if (b.desvioM > DESVIO_MAX_M) return null;
  // Readings sit a few meters off the drawn shape: carry that offset
  // from start to end so the icon starts and ends exactly on them.
  const offDe = somar(de, pontoNaDistancia(tr, a.distM), -1);
  const offPara = somar(para, pontoNaDistancia(tr, b.distM), -1);
  return (k) => {
    const base = pontoNaDistancia(tr, a.distM + (b.distM - a.distM) * k);
    return [base[0] + offDe[0] * (1 - k) + offPara[0] * k, base[1] + offDe[1] * (1 - k) + offPara[1] * k];
  };
}

/**
 * The bus position at progress k ∈ [0, 1] from `de` to `para`, or null when
 * the move cannot be drawn honestly and the icon should jump. Tries each
 * candidate shape in order (the bus's own first: any line on the same street
 * draws the same path), then a short straight step.
 */
export function planejarMovimento(de: Coord, para: Coord, candidatos: Iterable<Tracado | undefined> = []): Movimento | null {
  if (de[0] === para[0] && de[1] === para[1]) return () => para;
  for (const tr of candidatos) {
    const mv = tr && pelaVia(de, para, tr);
    if (mv) return mv;
  }
  if (distanciaM(de, para) <= RETA_MAX_M) return (k) => [de[0] + (para[0] - de[0]) * k, de[1] + (para[1] - de[1]) * k];
  return null;
}

/** Grid cell of ~300 m. */
const CELULA = 0.003;
const celula = (p: Coord) => `${Math.floor(p[0] / CELULA)}:${Math.floor(p[1] / CELULA)}`;
const vizinhas = (p: Coord) => {
  const [x, y] = [Math.floor(p[0] / CELULA), Math.floor(p[1] / CELULA)];
  const out: string[] = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) out.push(`${x + dx}:${y + dy}`);
  return out;
};

/**
 * Spatial index of the network's shapes: which shapes pass near both
 * readings. Used when the bus's own shape is missing or stale.
 */
export function indexarTracados(tracados: Iterable<Tracado>) {
  const porCelula = new Map<string, Set<Tracado>>();
  for (const tr of tracados)
    for (const c of tr.coords) {
      const k = celula(c);
      let s = porCelula.get(k);
      if (!s) porCelula.set(k, (s = new Set()));
      s.add(tr);
    }
  const perto = (p: Coord) => {
    const s = new Set<Tracado>();
    for (const k of vizinhas(p)) for (const tr of porCelula.get(k) ?? []) s.add(tr);
    return s;
  };
  return {
    /** Shapes with a vertex within ~300–600 m of both points. */
    entre(de: Coord, para: Coord, limite = 12): Tracado[] {
      const b = perto(para);
      const out: Tracado[] = [];
      for (const tr of perto(de)) if (b.has(tr) && out.push(tr) >= limite) break;
      return out;
    },
  };
}
