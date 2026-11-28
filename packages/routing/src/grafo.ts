/**
 * Routing graph (ADR 0007). Pure data: built once per function instance from
 * the GTFS + typical segment times, then queried many times.
 */

/** Walking speed used for every walk edge (m/s). */
export const VELOCIDADE_PE_MPS = 1.2;
/** Longest walk between two stops in a transfer, in meters. */
export const RAIO_PE_M = 400;

export type Ponto = { stopId: string; nome: string; lat: number; lon: number };

export type Tracado = {
  shapeId: string;
  /** Line number shown to passengers, e.g. "371". */
  linha: string;
  destino: string | null;
  /** Planned headway at the query time, seconds. Null: no service now, skip. */
  intervaloS: number | null;
  /** Stops in travel order (a loop may repeat a stop). */
  paradas: string[];
  /** paradas.length - 1 entries: typical seconds from stop i to stop i + 1. */
  tempoTrechoS: number[];
};

export type Vizinho = { stopId: string; distM: number };

export type Grafo = {
  pontos: Map<string, Ponto>;
  tracados: Tracado[];
  /** stopId → every (tracado index, position) where a line stops there. */
  passagens: Map<string, { t: number; i: number }[]>;
  /** stopId → stops within RAIO_PE_M on foot (straight-line distance). */
  vizinhos: Map<string, Vizinho[]>;
};

const R_TERRA_M = 6_371_000;
const rad = (g: number) => (g * Math.PI) / 180;

export function distanciaM(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_TERRA_M * Math.asin(Math.sqrt(h));
}

/**
 * Spatial grid over the stops: cells of ~raioM, so a radius query only looks
 * at the 3×3 cells around a point instead of all ~7.7k stops.
 */
export class Grade {
  private celulas = new Map<string, Ponto[]>();
  private passoLat: number;
  private passoLon: number;

  constructor(pontos: Iterable<Ponto>, raioM = RAIO_PE_M, latRef = -22.9) {
    this.passoLat = raioM / 111_320;
    this.passoLon = raioM / (111_320 * Math.cos(rad(latRef)));
    for (const p of pontos) {
      const k = this.chave(p.lat, p.lon);
      const lista = this.celulas.get(k);
      if (lista) lista.push(p);
      else this.celulas.set(k, [p]);
    }
  }

  private chave(lat: number, lon: number, dy = 0, dx = 0) {
    return `${Math.floor(lat / this.passoLat) + dy}|${Math.floor(lon / this.passoLon) + dx}`;
  }

  /** Stops within raioM of a point, nearest first. raioM may exceed the cell size. */
  proximos(lat: number, lon: number, raioM: number): Vizinho[] {
    const alcance = Math.ceil(raioM / (this.passoLat * 111_320));
    const out: Vizinho[] = [];
    for (let dy = -alcance; dy <= alcance; dy++)
      for (let dx = -alcance; dx <= alcance; dx++)
        for (const p of this.celulas.get(this.chave(lat, lon, dy, dx)) ?? []) {
          const distM = distanciaM({ lat, lon }, p);
          if (distM <= raioM) out.push({ stopId: p.stopId, distM });
        }
    return out.sort((a, b) => a.distM - b.distM);
  }
}

/** Builds the indexes (stop → passages, walking neighbors) from stops and shapes. */
export type GrafoPronto = Grafo & { grade: Grade };

export function montarGrafo(pontosLista: Ponto[], tracados: Tracado[], raioPeM = RAIO_PE_M): GrafoPronto {
  const pontos = new Map(pontosLista.map((p) => [p.stopId, p]));
  const passagens = new Map<string, { t: number; i: number }[]>();
  tracados.forEach((tr, t) => {
    if (tr.tempoTrechoS.length !== Math.max(0, tr.paradas.length - 1))
      throw new Error(`tracado ${tr.shapeId}: ${tr.paradas.length} paradas e ${tr.tempoTrechoS.length} trechos`);
    tr.paradas.forEach((stopId, i) => {
      const lista = passagens.get(stopId);
      if (lista) lista.push({ t, i });
      else passagens.set(stopId, [{ t, i }]);
    });
  });

  // Only stops some line serves matter for transfers.
  const servidos = pontosLista.filter((p) => passagens.has(p.stopId));
  const grade = new Grade(servidos, raioPeM);
  const vizinhos = new Map<string, Vizinho[]>();
  for (const p of servidos)
    vizinhos.set(
      p.stopId,
      grade.proximos(p.lat, p.lon, raioPeM).filter((v) => v.stopId !== p.stopId),
    );

  return { pontos, tracados, passagens, vizinhos, grade };
}
