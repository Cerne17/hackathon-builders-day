import { LIMITES, dentroDoMunicipio } from "../limpeza";
import type { RegistroGps } from "../tipos";
import { FeedCorrompido, decodificarFeed, type EntidadeBruta } from "./protobuf";

/**
 * GTFS-Realtime adapter for the SMTR vehicle-position feeds (#129).
 *
 * The feeds are FULL_DATASET snapshots: each response lists the vehicles the
 * publisher has right now. A vehicle missing from one snapshot is NOT a
 * cancelled trip; it may simply not have reported. Consumers keep their last
 * position and let it age instead of deleting it.
 */

export type FonteAoVivo = "onibus" | "brt";

export const URL_FEED: Record<FonteAoVivo, string> = {
  onibus: "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions",
  brt: "https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions",
};

/** One normalized live position. Times are epoch milliseconds, UTC. */
export type PosicaoAoVivo = {
  /** `${fonte}:${idVeiculo}`: bus and BRT ids may collide, so the source is part of the key. */
  id: string;
  fonte: FonteAoVivo;
  idVeiculo: string;
  lat: number;
  lon: number;
  routeId: string | null;
  tripId: string | null;
  /** 0 and 1 are real directions; null means the feed did not send one. */
  directionId: 0 | 1 | null;
  /** Converted from the feed's m/s. Null when missing or absurd. */
  velocidadeKmh: number | null;
  /** Degrees clockwise from north, null when missing. */
  rumo: number | null;
  /** VehiclePosition.timestamp: when the vehicle took the reading. Null when absent. */
  observadoEm: number | null;
  /** FeedHeader.timestamp: when the publisher built the snapshot. Null when absent. */
  publicadoEm: number | null;
  /** When our collector received the response. Always ours, never the provider's. */
  recebidoEm: number;
};

export type MotivoDescarteAoVivo =
  | "sem_veiculo"
  | "sem_id"
  | "sem_posicao"
  | "fora_do_municipio"
  | "relogio_errado"
  | "reenvio_antigo"
  | "duplicado";

export type ErroFeed =
  | "rede"
  | "http"
  | "corrompido"
  | "versao"
  | "incrementalidade"
  | "antigo"
  | "vazio";

export type LeituraFeed =
  | {
      ok: true;
      fonte: FonteAoVivo;
      versao: string | null;
      publicadoEm: number | null;
      recebidoEm: number;
      posicoes: PosicaoAoVivo[];
      contagem: Record<MotivoDescarteAoVivo | "aceito", number>;
    }
  | { ok: false; fonte: FonteAoVivo; erro: ErroFeed; detalhe: string; recebidoEm: number };

/** A snapshot whose header is older than this is stale: the publisher stopped updating. */
export const FEED_ANTIGO_MS = 5 * 60 * 1000;
const VERSOES_ACEITAS = new Set(["1.0", "2.0"]);
const FULL_DATASET = 0;

const textoOuNulo = (s: string | undefined) => (s && s.trim() ? s.trim() : null);
const segundosParaMs = (s: number | undefined) => (s && s > 0 ? s * 1000 : null);

function velocidadeKmh(ms: number | undefined): number | null {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return null;
  const kmh = ms * 3.6;
  return kmh > LIMITES.velocidadeMaxima ? null : Math.round(kmh * 10) / 10;
}

function sentido(d: number | undefined): 0 | 1 | null {
  return d === 0 || d === 1 ? d : null;
}

function normalizarEntidade(
  e: EntidadeBruta,
  fonte: FonteAoVivo,
  publicadoEm: number | null,
  recebidoEm: number,
): PosicaoAoVivo | MotivoDescarteAoVivo {
  const v = e.veiculo;
  if (!v || e.removida) return "sem_veiculo";
  const idVeiculo = textoOuNulo(v.veiculo?.id) ?? textoOuNulo(e.id);
  if (!idVeiculo) return "sem_id";
  const lat = v.posicao?.latitude;
  const lon = v.posicao?.longitude;
  if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) return "sem_posicao";
  if (lat === 0 && lon === 0) return "sem_posicao";
  if (!dentroDoMunicipio(lat, lon)) return "fora_do_municipio";

  const observadoEm = segundosParaMs(v.timestamp);
  if (observadoEm !== null) {
    const atraso = recebidoEm - observadoEm;
    if (-atraso > LIMITES.futuroMs || atraso >= LIMITES.relogioErradoMs) return "relogio_errado";
    if (atraso > LIMITES.reenvioMs) return "reenvio_antigo";
  }

  const rumo = v.posicao?.bearing;
  return {
    id: `${fonte}:${idVeiculo}`,
    fonte,
    idVeiculo,
    lat,
    lon,
    routeId: textoOuNulo(v.viagem?.routeId),
    tripId: textoOuNulo(v.viagem?.tripId),
    directionId: sentido(v.viagem?.directionId),
    velocidadeKmh: velocidadeKmh(v.posicao?.speed),
    rumo: rumo !== undefined && Number.isFinite(rumo) && rumo >= 0 && rumo <= 360 ? rumo : null,
    observadoEm,
    publicadoEm,
    recebidoEm,
  };
}

/** Decodes and normalizes one feed response. Never throws: failures come back as `ok: false`. */
export function normalizarFeed(
  bytes: Uint8Array,
  { fonte, recebidoEm }: { fonte: FonteAoVivo; recebidoEm: number },
): LeituraFeed {
  const falha = (erro: ErroFeed, detalhe: string): LeituraFeed => ({ ok: false, fonte, erro, detalhe, recebidoEm });

  let feed;
  try {
    feed = decodificarFeed(bytes);
  } catch (e) {
    if (e instanceof FeedCorrompido) return falha("corrompido", e.message);
    throw e;
  }
  const h = feed.cabecalho;
  if (!h) return falha("corrompido", "feed sem FeedHeader");
  if (!h.versao || !VERSOES_ACEITAS.has(h.versao)) return falha("versao", `versão inesperada: ${h.versao ?? "ausente"}`);
  if ((h.incrementalidade ?? FULL_DATASET) !== FULL_DATASET) {
    return falha("incrementalidade", "feed DIFFERENTIAL; o adaptador só entende FULL_DATASET");
  }
  const publicadoEm = segundosParaMs(h.timestamp);
  if (publicadoEm !== null && recebidoEm - publicadoEm > FEED_ANTIGO_MS) {
    return falha("antigo", `publicado há ${Math.round((recebidoEm - publicadoEm) / 1000)} s`);
  }

  const contagem: Record<MotivoDescarteAoVivo | "aceito", number> = {
    aceito: 0,
    sem_veiculo: 0,
    sem_id: 0,
    sem_posicao: 0,
    fora_do_municipio: 0,
    relogio_errado: 0,
    reenvio_antigo: 0,
    duplicado: 0,
  };
  const porId = new Map<string, PosicaoAoVivo>();
  for (const e of feed.entidades) {
    const r = normalizarEntidade(e, fonte, publicadoEm, recebidoEm);
    if (typeof r === "string") {
      contagem[r]++;
      continue;
    }
    const anterior = porId.get(r.id);
    if (anterior) {
      contagem.duplicado++;
      // Keep the freshest reading of a vehicle listed twice.
      if ((r.observadoEm ?? 0) <= (anterior.observadoEm ?? 0)) continue;
    } else {
      contagem.aceito++;
    }
    porId.set(r.id, r);
  }
  if (!porId.size) return falha("vazio", `nenhuma posição válida em ${feed.entidades.length} entidades`);

  return { ok: true, fonte, versao: h.versao, publicadoEm, recebidoEm, posicoes: [...porId.values()], contagem };
}

export type OpcoesLeitura = {
  fonte: FonteAoVivo;
  /** Injected so tests and the collector control HTTP. */
  fetch: typeof globalThis.fetch;
  /** Injected clock; the domain never calls Date.now() itself. */
  agora: () => number;
  timeoutMs?: number;
  url?: string;
};

/** Fetches and normalizes one feed. Network and HTTP failures come back as `ok: false`. */
export async function lerFeedAoVivo({ fonte, fetch, agora, timeoutMs = 15_000, url }: OpcoesLeitura): Promise<LeituraFeed> {
  let bytes: Uint8Array;
  let recebidoEm: number;
  try {
    const resposta = await fetch(url ?? URL_FEED[fonte], {
      headers: { accept: "application/x-protobuf, application/octet-stream" },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    recebidoEm = agora();
    if (!resposta.ok) return { ok: false, fonte, erro: "http", detalhe: `HTTP ${resposta.status}`, recebidoEm };
    bytes = new Uint8Array(await resposta.arrayBuffer());
  } catch (e) {
    return { ok: false, fonte, erro: "rede", detalhe: e instanceof Error ? e.message : String(e), recebidoEm: agora() };
  }
  return normalizarFeed(bytes, { fonte, recebidoEm });
}

/**
 * Bridges a live position to the replay cleaner (`criarLimpador`), so the
 * collector drops duplicates and impossible jumps across polls with the same
 * rules as the replay. Returns null without an observation time: the cleaner
 * needs one, and inventing it from the header would hide the gap.
 */
export function paraRegistroGps(p: PosicaoAoVivo): { registro: RegistroGps; minutoUtc: string } | null {
  if (p.observadoEm === null) return null;
  return {
    registro: {
      id_veiculo: p.id,
      modo: p.fonte === "brt" ? "BRT" : "Ônibus",
      servico: p.routeId,
      sentido: p.directionId === null ? null : String(p.directionId),
      latitude: p.lat,
      longitude: p.lon,
      velocidade: p.velocidadeKmh,
      route_id: p.routeId,
      trip_id: p.tripId,
      shape_id: null,
      direction_id: p.directionId,
      datetime: new Date(p.observadoEm).toISOString(),
    },
    minutoUtc: new Date(p.recebidoEm).toISOString(),
  };
}
