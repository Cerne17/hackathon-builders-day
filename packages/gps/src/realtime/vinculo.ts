import { projetar, type PontoTracado } from "../geo";
import { DESVIO_MAX_M } from "../tracado";
import type { PosicaoAoVivo } from "./feed";

/**
 * Links a live position to a GTFS shape (#129).
 *
 * The feeds carry route_id, trip_id and direction_id but no shape_id. Order:
 *   1. trip_id found in the FULL trip index (not only the representative trip
 *      per shape that gtfs_shapes keeps) → that trip's shape;
 *   2. otherwise route_id + direction_id, only when exactly one shape serves it;
 *   3. either way, the position must project within 150 m of the shape.
 *
 * A shape match says the vehicle is compatible with the planned network. It
 * says nothing about how good an ETA from that vehicle will be.
 */

export type ViagemGtfs = { tripId: string; routeId: string; directionId: 0 | 1 | null; shapeId: string | null };

export type CatalogoGtfs = {
  /** Hash or label of the GTFS feed this catalogue was built from. */
  versao: string;
  viagens: Iterable<ViagemGtfs>;
  /** route_id → route_short_name. */
  linhas: Map<string, string>;
  tracados: Map<string, PontoTracado[]>;
};

export type IndiceGtfs = {
  versao: string;
  viagemPorId: Map<string, ViagemGtfs>;
  /** `${routeId}|${directionId}` → shapes that serve it. */
  tracadosPorLinhaSentido: Map<string, Set<string>>;
  linhas: Map<string, string>;
  tracados: Map<string, PontoTracado[]>;
};

export type EstadoVinculo = "trip" | "linha_sentido";
export type MotivoRecusa =
  | "sem_catalogo"
  | "sem_sentido"
  | "tracado_ambiguo"
  | "linha_incompativel"
  | "longe_do_tracado";

export type Vinculo =
  | {
      estado: EstadoVinculo;
      shapeId: string;
      routeId: string;
      linha: string | null;
      directionId: 0 | 1 | null;
      /** Distance along the shape, meters. */
      distM: number;
      desvioM: number;
    }
  | { estado: "recusado"; motivo: MotivoRecusa; shapeId?: string; desvioM?: number };

const chave = (routeId: string, directionId: 0 | 1) => `${routeId}|${directionId}`;

export function criarIndiceGtfs(catalogo: CatalogoGtfs): IndiceGtfs {
  const viagemPorId = new Map<string, ViagemGtfs>();
  const tracadosPorLinhaSentido = new Map<string, Set<string>>();
  for (const v of catalogo.viagens) {
    viagemPorId.set(v.tripId, v);
    if (!v.shapeId || v.directionId === null || !catalogo.tracados.has(v.shapeId)) continue;
    const k = chave(v.routeId, v.directionId);
    let s = tracadosPorLinhaSentido.get(k);
    if (!s) tracadosPorLinhaSentido.set(k, (s = new Set()));
    s.add(v.shapeId);
  }
  return { versao: catalogo.versao, viagemPorId, tracadosPorLinhaSentido, linhas: catalogo.linhas, tracados: catalogo.tracados };
}

type Candidato = { estado: EstadoVinculo; shapeId: string; routeId: string; directionId: 0 | 1 | null };

function candidato(p: Pick<PosicaoAoVivo, "tripId" | "routeId" | "directionId">, indice: IndiceGtfs): Candidato | MotivoRecusa {
  const viagem = p.tripId ? indice.viagemPorId.get(p.tripId) : undefined;
  if (viagem) {
    // Conflicting route or direction means one of the fields is wrong; do not guess which.
    if (p.routeId && p.routeId !== viagem.routeId) return "linha_incompativel";
    if (p.directionId !== null && viagem.directionId !== null && p.directionId !== viagem.directionId) {
      return "linha_incompativel";
    }
    if (!indice.linhas.has(viagem.routeId)) return "sem_catalogo";
    if (viagem.shapeId && indice.tracados.has(viagem.shapeId)) {
      return { estado: "trip", shapeId: viagem.shapeId, routeId: viagem.routeId, directionId: viagem.directionId };
    }
  }

  const routeId = p.routeId ?? viagem?.routeId ?? null;
  if (!routeId || !indice.linhas.has(routeId)) return "sem_catalogo";
  const directionId = p.directionId ?? viagem?.directionId ?? null;
  if (directionId === null) return "sem_sentido";
  const tracados = indice.tracadosPorLinhaSentido.get(chave(routeId, directionId));
  if (!tracados?.size) return "sem_catalogo";
  if (tracados.size > 1) return "tracado_ambiguo";
  const [shapeId] = tracados;
  return { estado: "linha_sentido", shapeId, routeId, directionId };
}

export function vincular(
  p: Pick<PosicaoAoVivo, "tripId" | "routeId" | "directionId" | "lat" | "lon">,
  indice: IndiceGtfs,
): Vinculo {
  const c = candidato(p, indice);
  if (typeof c === "string") return { estado: "recusado", motivo: c };
  const { distM, desvioM } = projetar(indice.tracados.get(c.shapeId)!, p.lat, p.lon);
  if (!Number.isFinite(distM) || !Number.isFinite(desvioM)) return { estado: "recusado", motivo: "sem_catalogo" };
  if (desvioM > DESVIO_MAX_M) return { estado: "recusado", motivo: "longe_do_tracado", shapeId: c.shapeId, desvioM };
  return { ...c, linha: indice.linhas.get(c.routeId) ?? null, distM, desvioM };
}

export type ContagemVinculosAoVivo = Record<EstadoVinculo | MotivoRecusa, number>;

export function contagemVinculosAoVivo(): ContagemVinculosAoVivo {
  return {
    trip: 0,
    linha_sentido: 0,
    sem_catalogo: 0,
    sem_sentido: 0,
    tracado_ambiguo: 0,
    linha_incompativel: 0,
    longe_do_tracado: 0,
  };
}

/** Links every position and counts outcomes: direct, by line/direction, geometric rejection, no catalogue... */
export function vincularTodos(posicoes: PosicaoAoVivo[], indice: IndiceGtfs) {
  const contagem = contagemVinculosAoVivo();
  const vinculos = posicoes.map((p) => {
    const v = vincular(p, indice);
    contagem[v.estado === "recusado" ? v.motivo : v.estado]++;
    return { posicao: p, vinculo: v };
  });
  return { vinculos, contagem };
}

type Linha = Record<string, string>;

/** Builds a catalogue from parsed GTFS rows (trips.txt, routes.txt, shapes.txt). */
export function catalogoDeLinhasGtfs(
  versao: string,
  { trips, routes, shapes }: { trips: Linha[]; routes: Linha[]; shapes: Linha[] },
): CatalogoGtfs {
  const linhas = new Map(routes.map((r) => [r.route_id, r.route_short_name]));
  const pontos = new Map<string, { seq: number; p: PontoTracado }[]>();
  for (const s of shapes) {
    let l = pontos.get(s.shape_id);
    if (!l) pontos.set(s.shape_id, (l = []));
    l.push({
      seq: Number(s.shape_pt_sequence),
      p: [Number(s.shape_pt_lon), Number(s.shape_pt_lat), Number(s.shape_dist_traveled || 0)],
    });
  }
  const tracados = new Map<string, PontoTracado[]>();
  for (const [id, l] of pontos) {
    if (l.length < 2) continue;
    tracados.set(id, l.sort((a, b) => a.seq - b.seq).map((x) => x.p));
  }
  const viagens = trips.map((t): ViagemGtfs => ({
    tripId: t.trip_id,
    routeId: t.route_id,
    directionId: t.direction_id === "0" ? 0 : t.direction_id === "1" ? 1 : null,
    shapeId: t.shape_id || null,
  }));
  return { versao, viagens, linhas, tracados };
}
