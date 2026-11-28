/**
 * Framing of the route image the Telegram bot sends after the route steps:
 * which raster tiles to fetch and where each leg, the start and the end land
 * in the picture. Pure Web Mercator math, no I/O, so it is unit tested.
 */
import type { RotaApi } from "@repo/shared";

export const LARGURA = 1024;
export const ALTURA = 768;
/** Free space around the route, so markers are not cut at the edges. */
const MARGEM = 110;
/** Each tile is drawn at 512 px (2x), so labels stay readable in a 1024 px image. */
export const TILE = 512;
const ZOOM_MIN = 10;
const ZOOM_MAX = 17;

type Ponto = { lat: number; lon: number };
export type Xy = [number, number];
export type TrechoNoMapa = { tipo: "pe" | "onibus"; linha?: string; pontos: Xy[] };
export type Quadro = {
  zoom: number;
  tiles: { z: number; x: number; y: number; esquerda: number; topo: number }[];
  trechos: TrechoNoMapa[];
  partida: Xy;
  chegada: Xy;
};

/** World pixel of a point at a zoom (Web Mercator, TILE px tiles). */
function mundo({ lat, lon }: Ponto, zoom: number): Xy {
  const s = TILE * 2 ** zoom;
  const phi = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return [((lon + 180) / 360) * s, ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * s];
}

function pontosDaPerna(perna: RotaApi["pernas"][number]): Ponto[] {
  return perna.tipo === "pe" ? [perna.de, perna.para] : perna.paradas;
}

/** Picture of a route; null when it has no point to draw. */
export function enquadrarRota(rota: RotaApi): Quadro | null {
  const pernas = rota.pernas.map((p) => ({ perna: p, pontos: pontosDaPerna(p) })).filter((p) => p.pontos.length > 0);
  const todos = pernas.flatMap((p) => p.pontos);
  if (!todos.length) return null;

  // Deepest zoom where the whole route fits inside the margins.
  let zoom = ZOOM_MAX;
  for (; zoom > ZOOM_MIN; zoom--) {
    const xy = todos.map((p) => mundo(p, zoom));
    const w = Math.max(...xy.map((c) => c[0])) - Math.min(...xy.map((c) => c[0]));
    const h = Math.max(...xy.map((c) => c[1])) - Math.min(...xy.map((c) => c[1]));
    if (w <= LARGURA - 2 * MARGEM && h <= ALTURA - 2 * MARGEM) break;
  }
  const xy = todos.map((p) => mundo(p, zoom));
  const cx = (Math.max(...xy.map((c) => c[0])) + Math.min(...xy.map((c) => c[0]))) / 2;
  const cy = (Math.max(...xy.map((c) => c[1])) + Math.min(...xy.map((c) => c[1]))) / 2;
  const esquerda = cx - LARGURA / 2;
  const topo = cy - ALTURA / 2;
  const naImagem = (p: Ponto): Xy => {
    const [x, y] = mundo(p, zoom);
    return [Math.round((x - esquerda) * 10) / 10, Math.round((y - topo) * 10) / 10];
  };

  const n = 2 ** zoom;
  const tiles: Quadro["tiles"] = [];
  for (let ty = Math.floor(topo / TILE); ty <= Math.floor((topo + ALTURA - 1) / TILE); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(esquerda / TILE); tx <= Math.floor((esquerda + LARGURA - 1) / TILE); tx++) {
      tiles.push({ z: zoom, x: ((tx % n) + n) % n, y: ty, esquerda: Math.round(tx * TILE - esquerda), topo: Math.round(ty * TILE - topo) });
    }
  }

  return {
    zoom,
    tiles,
    trechos: pernas.map(({ perna, pontos }) => ({
      tipo: perna.tipo,
      ...(perna.tipo === "onibus" ? { linha: perna.linha } : {}),
      pontos: pontos.map(naImagem),
    })),
    partida: naImagem(todos[0]),
    chegada: naImagem(todos.at(-1)!),
  };
}
