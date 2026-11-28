/** Shape polyline point: [lon, lat, distance along the shape in meters]. */
export type PontoTracado = [number, number, number];

const M_LAT = 110_540;
const M_LON_EQUADOR = 111_320;

/** Projects a position onto the full polyline, optionally restricting the search along the shape. */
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
