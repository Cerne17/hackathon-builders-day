import { type Db, gtfsRoutes } from "@repo/db";
import { FEED_ANTIGO_MS, type FonteAoVivo, type LeituraFeed, type PosicaoAoVivo, lerFeedAoVivo } from "@repo/gps";

/**
 * Live fleet from the SMTR GTFS-Realtime feeds, first slice of #130 / #131.
 *
 * - One collection per feed every 30 s at most (the feeds announce
 *   max-age=30), shared by every request of this function instance, with a
 *   single in-flight fetch (two clients at the same time cause one call).
 * - A failed or empty poll keeps the last good snapshot and reports it as old;
 *   it never falls back to the replay.
 * - A vehicle's age comes from its own observation time, never from when we
 *   polled: an unchanged snapshot does not make positions look fresher.
 *
 * Not yet here (#130 part 2): persistence with retention and a scheduled
 * collector; until then each function instance keeps its own cache.
 */

export const INTERVALO_COLETA_MS = 30_000;
/** A vehicle observed up to this long ago is "atual". */
export const GPS_ATUAL_S = 120;
/** Older than this it leaves the map: we do not show where it was 10 minutes ago. */
export const GPS_RETIRAR_S = 600;
/** Without a good poll for this long the source is shown as old, not live. */
const COLETA_ANTIGA_MS = 90_000;

type Cache = {
  ultimaOk: Extract<LeituraFeed, { ok: true }> | null;
  ultimaTentativa: number;
  ultimoErro: { erro: string; detalhe: string; em: number } | null;
  emAndamento: Promise<void> | null;
};
const caches: Record<FonteAoVivo, Cache> = {
  onibus: { ultimaOk: null, ultimaTentativa: 0, ultimoErro: null, emAndamento: null },
  brt: { ultimaOk: null, ultimaTentativa: 0, ultimoErro: null, emAndamento: null },
};

async function coletar(fonte: FonteAoVivo, agora: () => number) {
  const c = caches[fonte];
  if (c.emAndamento) return c.emAndamento;
  if (agora() - c.ultimaTentativa < INTERVALO_COLETA_MS) return;
  c.ultimaTentativa = agora();
  c.emAndamento = lerFeedAoVivo({ fonte, fetch: globalThis.fetch, agora })
    .then((l) => {
      if (l.ok) {
        c.ultimaOk = l;
        c.ultimoErro = null;
      } else c.ultimoErro = { erro: l.erro, detalhe: l.detalhe, em: l.recebidoEm };
    })
    .finally(() => {
      c.emAndamento = null;
    });
  return c.emAndamento;
}

let linhasPorRota: Promise<Map<string, string>> | undefined;
/** route_id → number passengers see ("415", "SP759"), from the GTFS already loaded for the demo. */
function linhas(db: Db) {
  linhasPorRota ??= db
    .select({ routeId: gtfsRoutes.routeId, linha: gtfsRoutes.shortName })
    .from(gtfsRoutes)
    .then((rs) => new Map(rs.map((r) => [r.routeId, r.linha])))
    .catch((e) => {
      linhasPorRota = undefined;
      throw e;
    });
  return linhasPorRota;
}

export type EstadoFonte = "atual" | "antigo" | "indisponivel";

export type VeiculoAoVivo = Pick<
  PosicaoAoVivo,
  "id" | "fonte" | "idVeiculo" | "lat" | "lon" | "routeId" | "directionId" | "velocidadeKmh" | "rumo"
> & {
  linha: string | null;
  observadoEm: string | null;
  /** Seconds since the vehicle's own reading; null when the feed sent no time. */
  idadeS: number | null;
  atual: boolean;
};

export type FonteResumo = {
  fonte: FonteAoVivo;
  estado: EstadoFonte;
  ultimaColetaOk: string | null;
  publicadoEm: string | null;
  erro: string | null;
  veiculos: number;
};

const iso = (ms: number | null | undefined) => (ms ? new Date(ms).toISOString() : null);

/** Current live fleet for the requested sources, collecting first when the cache is due. */
export async function frotaAoVivo(db: Db, fontes: FonteAoVivo[], agora: () => number = Date.now) {
  await Promise.all(fontes.map((f) => coletar(f, agora)));
  const nomes = await linhas(db).catch(() => new Map<string, string>());
  const t = agora();
  const resumo: FonteResumo[] = [];
  const veiculos: VeiculoAoVivo[] = [];
  for (const fonte of fontes) {
    const c = caches[fonte];
    const ok = c.ultimaOk;
    const recente = ok && t - ok.recebidoEm < COLETA_ANTIGA_MS && (ok.publicadoEm === null || t - ok.publicadoEm < FEED_ANTIGO_MS);
    let n = 0;
    for (const p of ok?.posicoes ?? []) {
      const idadeS = p.observadoEm === null ? null : Math.max(0, Math.round((t - p.observadoEm) / 1000));
      if (idadeS !== null && idadeS > GPS_RETIRAR_S) continue;
      n++;
      veiculos.push({
        id: p.id,
        fonte: p.fonte,
        idVeiculo: p.idVeiculo,
        lat: p.lat,
        lon: p.lon,
        routeId: p.routeId,
        directionId: p.directionId,
        velocidadeKmh: p.velocidadeKmh,
        rumo: p.rumo,
        linha: p.routeId ? (nomes.get(p.routeId) ?? null) : null,
        observadoEm: iso(p.observadoEm),
        idadeS,
        atual: idadeS !== null && idadeS <= GPS_ATUAL_S,
      });
    }
    resumo.push({
      fonte,
      estado: !ok ? "indisponivel" : recente ? "atual" : "antigo",
      ultimaColetaOk: iso(ok?.recebidoEm),
      publicadoEm: iso(ok?.publicadoEm),
      erro: c.ultimoErro ? `${c.ultimoErro.erro}: ${c.ultimoErro.detalhe}` : null,
      veiculos: n,
    });
  }
  return { geradoEm: new Date(t).toISOString(), fontes: resumo, veiculos };
}
