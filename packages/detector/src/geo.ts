/**
 * Planar geometry over shapes. Same local projection as the official
 * `chegadas_observadas.py`, so distances along a shape match the judges'.
 */
const LAT0 = -22.9;
const KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
const KY = 110_540;

export const paraX = (lon: number) => (lon + 43.2) * KX;
export const paraY = (lat: number) => (lat - LAT0) * KY;

/** A shape polyline in local meters with cumulative distance along it. */
export type Polilinha = { x: Float64Array; y: Float64Array; d: Float64Array; comprimento: number };

export function criarPolilinha(pontos: { lat: number; lon: number }[]): Polilinha {
  const n = pontos.length;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const d = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = paraX(pontos[i]!.lon);
    y[i] = paraY(pontos[i]!.lat);
    if (i > 0) d[i] = d[i - 1]! + Math.hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!);
  }
  return { x, y, d, comprimento: n ? d[n - 1]! : 0 };
}

export type Projecao = {
  /** Distance along the shape of the closest point, meters. */
  dist: number;
  /** Distance from the point to the shape, meters. */
  afastamento: number;
};

/**
 * Closest point of the polyline. With `anterior` (last distance along the
 * shape) it first looks in a window ahead of it, which keeps loops and
 * out-and-back shapes from snapping to the wrong leg.
 */
export function projetar(
  p: Polilinha,
  lat: number,
  lon: number,
  anterior?: number,
  janela: [number, number] = [-150, 2500],
  afastamentoJanelaM = 60,
): Projecao {
  const px = paraX(lon);
  const py = paraY(lat);
  let melhor: Projecao = { dist: 0, afastamento: Infinity };
  let melhorJ: Projecao = { dist: 0, afastamento: Infinity };
  const { x, y, d } = p;
  if (x.length === 1) return { dist: 0, afastamento: Math.hypot(px - x[0]!, py - y[0]!) };
  for (let i = 0; i < x.length - 1; i++) {
    const ax = x[i]!;
    const ay = y[i]!;
    const vx = x[i + 1]! - ax;
    const vy = y[i + 1]! - ay;
    const l2 = vx * vx + vy * vy || 1e-9;
    let t = ((px - ax) * vx + (py - ay) * vy) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const off = Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
    const along = d[i]! + t * Math.sqrt(l2);
    if (off < melhor.afastamento) melhor = { dist: along, afastamento: off };
    if (
      anterior !== undefined &&
      off < melhorJ.afastamento &&
      along >= anterior + janela[0] &&
      along <= anterior + janela[1]
    ) {
      melhorJ = { dist: along, afastamento: off };
    }
  }
  return melhorJ.afastamento <= afastamentoJanelaM ? melhorJ : melhor;
}

/** Distance in meters between two lat/lon points in the local projection. */
export function distanciaPlanaM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  return Math.hypot(paraX(lon1) - paraX(lon2), paraY(lat1) - paraY(lat2));
}
