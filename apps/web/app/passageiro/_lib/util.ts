/** Fallback only when the API sends no fare: Bilhete Único Carioca (GTFS BUC_*), R$ 5,00, one free transfer within 3 h. */
export const TARIFA_BUC = 5;
export const preco = (embarques: number) => TARIFA_BUC * Math.max(1, Math.ceil(embarques / 2));
/** Route fare from the GTFS (issue #64), falling back to the Bilhete Único estimate. */
export const precoDaRota = (r: { embarques: number; preco?: { reais: number } }) => r.preco?.reais ?? preco(r.embarques);
export const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** GTFS stop names like "Geógrafo Milton Santos :: Linhas Municipais e via São Cristóvão" → the part before "::". */
export const nomeCurto = (nome: string) => nome.split(" :: ")[0].trim();

export const minutos = (s: number) => Math.max(0, Math.round(s / 60));

/** "10:42" in Rio time (UTC−3) for an instant in ms. */
export function hora(ms: number) {
  const d = new Date(ms - 3 * 3_600_000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}
export function horaSeg(ms: number) {
  const d = new Date(ms - 3 * 3_600_000);
  return `${hora(ms)}:${String(d.getUTCSeconds()).padStart(2, "0")}`;
}

export function distanciaM(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6_371_000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Walking minutes at 1.2 m/s (same speed as the router), straight line × 1.3 for street detours. */
export const minutosAPe = (m: number) => Math.max(1, Math.round((m * 1.3) / 1.2 / 60));

export const dentroDoRio = (p: { lat: number; lon: number }) => p.lat > -23.1 && p.lat < -22.7 && p.lon > -43.8 && p.lon < -43.1;

/** GTFS colors come without '#'; null falls back to the line blue used in the prototype. */
export const corDaLinha = (c: string | null | undefined) => (c ? `#${c.replace(/^#/, "")}` : "#1B47B9");

/** Relative luminance 0..1 of a #RRGGBB color. */
function luminancia(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/**
 * Line color for drawing on the map: the GTFS color, unless it is too light to
 * see on the street map (e.g. gray "Circular" lines), then null so the map uses
 * the brand's info blue.
 */
export const corNoMapa = (c: string | null | undefined) => {
  const hex = corDaLinha(c);
  return luminancia(hex) > 0.6 ? null : hex;
};

/** Index of the polyline vertex closest to a point (planar is fine at city scale). */
export function indiceMaisProximo(linha: [number, number][], p: { lat: number; lon: number }) {
  let melhor = 0;
  let d = Infinity;
  linha.forEach(([lon, lat], i) => {
    const x = (lon - p.lon) * Math.cos((p.lat * Math.PI) / 180);
    const y = lat - p.lat;
    if (x * x + y * y < d) {
      d = x * x + y * y;
      melhor = i;
    }
  });
  return melhor;
}

/** A bus farther than this from its line is off the route (or the GPS is wrong): no stretch. */
const FORA_DA_LINHA_M = 150;

/**
 * Stretch of a line from `de` to `ate` in travel order; wraps around for
 * circular lines. Null when `de` is not on the line.
 */
export function trechoDaLinha(linha: [number, number][], de: { lat: number; lon: number }, ate: { lat: number; lon: number }) {
  if (linha.length < 2) return null;
  const i = indiceMaisProximo(linha, de);
  const j = indiceMaisProximo(linha, ate);
  if (distanciaM(de, { lon: linha[i][0], lat: linha[i][1] }) > FORA_DA_LINHA_M) return null;
  if (i <= j) return linha.slice(i, j + 1);
  // Past the stop on this shape: only a closed loop (circular line) comes back around.
  const [lon0, lat0] = linha[0];
  const [lon1, lat1] = linha[linha.length - 1];
  const circular = distanciaM({ lat: lat0, lon: lon0 }, { lat: lat1, lon: lon1 }) < 300;
  return circular ? [...linha.slice(i), ...linha.slice(0, j + 1)] : null;
}

/** Black or white text on a line color, by luminance. */
export function textoSobre(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#0B1F1B" : "#FFFFFF";
}
