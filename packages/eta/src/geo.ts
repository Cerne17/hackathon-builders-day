/** Shape polyline point: [lon, lat, distance along the shape in meters]. */
export type PontoTracado = [number, number, number];

const M_LAT = 110_540;
const M_LON_EQUADOR = 111_320;

/**
 * Projects a position onto a polyline, returning the distance along it and the
 * perpendicular offset. Local equirectangular approximation: fine at city scale.
 * `janela` restricts the search to a distance range (disambiguates loops).
 */
export function projetar(
  pontos: PontoTracado[],
  lat: number,
  lon: number,
  janela?: { minM: number; maxM: number },
): { distM: number; desvioM: number } {
  const kx = M_LON_EQUADOR * Math.cos((lat * Math.PI) / 180);
  let melhor = { distM: 0, desvioM: Number.POSITIVE_INFINITY };
  for (let i = 0; i < pontos.length - 1; i++) {
    const [lon1, lat1, d1] = pontos[i];
    const [lon2, lat2, d2] = pontos[i + 1];
    if (janela && (d2 < janela.minM || d1 > janela.maxM)) continue;
    const ax = (lon2 - lon1) * kx;
    const ay = (lat2 - lat1) * M_LAT;
    const px = (lon - lon1) * kx;
    const py = (lat - lat1) * M_LAT;
    const len2 = ax * ax + ay * ay;
    const f = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * ax + py * ay) / len2));
    const dx = px - f * ax;
    const dy = py - f * ay;
    const desvio = Math.sqrt(dx * dx + dy * dy);
    if (desvio < melhor.desvioM) melhor = { distM: d1 + f * (d2 - d1), desvioM: desvio };
  }
  return melhor;
}

/** Straight-line distance in meters. */
export function distanciaM(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = Math.PI / 180;
  const x =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(x));
}
