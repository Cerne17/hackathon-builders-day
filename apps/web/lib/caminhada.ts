/**
 * Walking path along the streets (#84), from OpenStreetMap through the public
 * OSRM foot router run by FOSSGIS (routing.openstreetmap.de, free, no key,
 * fair use). Only coordinates are sent, from our server, never who asked.
 * When the router is slow or down, falls back to the straight line, so a
 * passenger screen never breaks because of it.
 */
import { VELOCIDADE_PE_MPS, distanciaM } from "@repo/routing";

const ROTEADOR = "https://routing.openstreetmap.de/routed-foot/route/v1/foot";
const TEMPO_LIMITE_MS = 4000;
/** Longer walks are not worth a request: the passenger takes a bus. */
const MAX_RETA_M = 3000;
/** Straight line × this ≈ street distance when the router is unavailable. */
const FATOR_RUAS = 1.3;

export type Ponto = { lat: number; lon: number };
export type Caminhada = {
  /** [lon, lat] polyline. */
  coords: [number, number][];
  distM: number;
  /** At the router's walking speed (1.2 m/s), so it matches the route times. */
  duracaoS: number;
  fonte: "ruas" | "reta";
};

// Per-instance cache; ~11 m rounding so a phone's small GPS jitter hits it.
const cache = new Map<string, Promise<Caminhada>>();
const MAX_CACHE = 1000;
const chave = (a: Ponto, b: Ponto) => [a.lat, a.lon, b.lat, b.lon].map((x) => x.toFixed(4)).join(",");

function reta(de: Ponto, para: Ponto): Caminhada {
  const distM = distanciaM(de, para) * FATOR_RUAS;
  return { coords: [[de.lon, de.lat], [para.lon, para.lat]], distM, duracaoS: distM / VELOCIDADE_PE_MPS, fonte: "reta" };
}

async function consultar(de: Ponto, para: Ponto): Promise<Caminhada> {
  if (distanciaM(de, para) > MAX_RETA_M) return reta(de, para);
  const url = `${ROTEADOR}/${de.lon},${de.lat};${para.lon},${para.lat}?overview=full&geometries=geojson`;
  const r = await fetch(url, {
    signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    headers: { "User-Agent": "monitor-mobilidade-rio/0.1 (POC Builders Day)" },
  });
  if (!r.ok) throw new Error(`roteador a pé: HTTP ${r.status}`);
  const d = (await r.json()) as { code: string; routes?: { distance: number; geometry: { coordinates: [number, number][] } }[] };
  const rota = d.code === "Ok" ? d.routes?.[0] : undefined;
  if (!rota || rota.geometry.coordinates.length < 2) throw new Error(`roteador a pé: ${d.code}`);
  // Start and end exactly at the person and at the stop, not at the snapped street points.
  const coords: [number, number][] = [[de.lon, de.lat], ...rota.geometry.coordinates, [para.lon, para.lat]];
  return { coords, distM: rota.distance, duracaoS: rota.distance / VELOCIDADE_PE_MPS, fonte: "ruas" };
}

export function caminhada(de: Ponto, para: Ponto): Promise<Caminhada> {
  const k = chave(de, para);
  let p = cache.get(k);
  if (!p) {
    p = consultar(de, para).catch(() => {
      cache.delete(k); // try the router again next time
      return reta(de, para);
    });
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
    cache.set(k, p);
  }
  return p;
}
