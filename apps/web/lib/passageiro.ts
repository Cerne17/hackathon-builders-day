/**
 * Server-side helpers behind the passenger APIs (#19): simulated instant,
 * cached ETA network, replay → GPS tracks, forecasts per stop and alerts.
 */
import {
  type Db,
  and,
  decisoes,
  desc,
  eq,
  eventos,
  FAIXA_TODAS,
  gte,
  gtfsRoutes,
  gtfsShapeStops,
  gtfsShapes,
  inArray,
  lte,
  posicoesReplay,
  sql,
  tracadoVelocidades,
  trechoTempos,
  triagens,
} from "@repo/db";
import { type Rede, type RegistroGps, carregarRede, montarRede, preverChegada } from "@repo/eta";
import { avisosAoVivoPublicos, publicaAviso, VIGENCIA_AVISO_AO_VIVO_MS } from "@repo/incidentes";
import { minutoDoInstante } from "@repo/gps";
import { type AlertaApi, type ChegadaApi, type ContextoOperacao, type Fonte, GPS_MUDO_S } from "@repo/shared";
import { prepararEtaSmtr } from "./eta-smtr";

/** How far back the replay is read to rebuild each vehicle's recent track. */
const JANELA_TRILHA_MS = 10 * 60_000;

/** Rio local time (UTC−3, no DST): day type and minutes since midnight. */
export function horaLocal(ms: number) {
  const d = new Date(ms - 3 * 3_600_000);
  const semana = d.getUTCDay();
  const dia = semana === 0 ? ("domingo" as const) : semana === 6 ? ("sabado" as const) : ("util" as const);
  return { dia, minutosDoDia: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

let rede: Promise<Rede> | undefined;

type DadosTracado = {
  shape: { shapeId: string; pontos: [number, number, number][] };
  paradas: { shapeId: string; seq: number; stopId: string; distM: number }[];
  tempos: (typeof trechoTempos.$inferSelect)[];
  velocidades: (typeof tracadoVelocidades.$inferSelect)[];
};
const porTracado = new Map<string, Promise<DadosTracado | null>>();
let velocidadeRede: Promise<number> | undefined;

async function carregarTracados(db: Db, ids: string[]) {
  const [shapes, paradas, tempos, velocidades] = await Promise.all([
    db.select({ shapeId: gtfsShapes.shapeId, pontos: gtfsShapes.pontos }).from(gtfsShapes).where(inArray(gtfsShapes.shapeId, ids)),
    db
      .select({ shapeId: gtfsShapeStops.shapeId, seq: gtfsShapeStops.seq, stopId: gtfsShapeStops.stopId, distM: gtfsShapeStops.distM })
      .from(gtfsShapeStops)
      .where(inArray(gtfsShapeStops.shapeId, ids)),
    db.select().from(trechoTempos).where(inArray(trechoTempos.shapeId, ids)),
    db.select().from(tracadoVelocidades).where(inArray(tracadoVelocidades.shapeId, ids)),
  ]);
  const out = new Map<string, DadosTracado>();
  for (const s of shapes) out.set(s.shapeId, { shape: s, paradas: [], tempos: [], velocidades: [] });
  for (const x of paradas) out.get(x.shapeId)?.paradas.push(x);
  for (const x of tempos) out.get(x.shapeId)?.tempos.push(x);
  for (const x of velocidades) out.get(x.shapeId)?.velocidades.push(x);
  return out;
}

/** ETA network for some shapes only, cached per shape for the function instance. */
async function redeParcial(db: Db, shapeIds: string[]): Promise<Rede> {
  velocidadeRede ??= db
    .execute(sql`select percentile_cont(0.5) within group (order by mediana_mps) as v from tracado_velocidades where faixa_min = ${FAIXA_TODAS}`)
    .then((r) => Number((r.rows[0] as { v: number }).v))
    .catch((e) => {
      velocidadeRede = undefined;
      throw e;
    });
  const ids = [...new Set(shapeIds)];
  const faltam = ids.filter((id) => !porTracado.has(id));
  if (faltam.length) {
    const lote = carregarTracados(db, faltam);
    for (const id of faltam) {
      const p = lote.then((m) => m.get(id) ?? null);
      p.catch(() => porTracado.delete(id));
      porTracado.set(id, p);
    }
  }
  const [dados, v] = await Promise.all([Promise.all(ids.map((id) => porTracado.get(id)!)), velocidadeRede]);
  const ok = dados.filter((d): d is DadosTracado => d !== null);
  return montarRede({
    shapes: ok.map((d) => d.shape),
    paradas: ok.flatMap((d) => d.paradas),
    tempos: ok.flatMap((d) => d.tempos),
    velocidades: ok.flatMap((d) => d.velocidades),
    velocidadeRedeMps: v,
  });
}

/**
 * ETA network. With `shapeIds`, loads only those shapes (cached per shape):
 * passenger requests touch a few dozen shapes, and loading the whole network
 * far from the database (local dev in Rio → Neon iad1) gets the response cut.
 * Without them, the whole network, loaded once per function instance.
 */
export function redeEta(db: Db, shapeIds?: string[]) {
  if (shapeIds) return redeParcial(db, shapeIds);
  rede ??= carregarRede(db).catch((e) => {
    rede = undefined;
    throw e;
  });
  return rede;
}

/**
 * Recent GPS track of every vehicle on the given shapes (or all), as known at T, from
 * the per-minute replay. The replay already applies the availability rule;
 * each distinct reading becomes one record.
 */
export async function trilhasRecentes(db: Db, shapeIds: string[] | "todos", T: number) {
  if (shapeIds !== "todos" && shapeIds.length === 0) return new Map<string, RegistroGps[]>();
  const ate = minutoDoInstante(T);
  const rows = await db
    .select({
      instante: posicoesReplay.instante,
      idVeiculo: posicoesReplay.idVeiculo,
      servico: posicoesReplay.servico,
      shapeId: posicoesReplay.shapeId,
      lat: posicoesReplay.latitude,
      lon: posicoesReplay.longitude,
      registradoEm: posicoesReplay.registradoEm,
    })
    .from(posicoesReplay)
    .where(
      and(
        gte(posicoesReplay.instante, new Date(ate - JANELA_TRILHA_MS)),
        lte(posicoesReplay.instante, new Date(ate)),
        shapeIds === "todos" ? undefined : inArray(posicoesReplay.shapeId, shapeIds),
      ),
    );

  const trilhas = new Map<string, RegistroGps[]>();
  for (const r of rows) {
    const lista = trilhas.get(r.idVeiculo) ?? [];
    const t = r.registradoEm.getTime();
    if (!lista.some((x) => x.t === t))
      lista.push({ t, minuto: r.instante.getTime() - 1, lat: r.lat, lon: r.lon, shapeId: r.shapeId, servico: r.servico });
    trilhas.set(r.idVeiculo, lista);
  }
  for (const l of trilhas.values()) l.sort((a, b) => a.t - b.t);
  return trilhas;
}

type InfoTracado = { shapeId: string; linha: string; destino: string | null };

/** Line number and headsign of each shape. */
export async function infoTracados(db: Db, shapeIds: string[]): Promise<Map<string, InfoTracado>> {
  if (shapeIds.length === 0) return new Map();
  const rows = await db
    .select({ shapeId: gtfsShapes.shapeId, linha: gtfsRoutes.shortName, destino: gtfsShapes.headsign })
    .from(gtfsShapes)
    .innerJoin(gtfsRoutes, eq(gtfsShapes.routeId, gtfsRoutes.routeId))
    .where(inArray(gtfsShapes.shapeId, shapeIds));
  return new Map(rows.map((r) => [r.shapeId, r]));
}

/**
 * Next buses at a stop at instant T, soonest first. A vehicle whose GPS went
 * silent (> GPS_MUDO_S) is listed with its last-seen age and no forecast,
 * so the screen can say "última posição há X min" instead of inventing an ETA.
 */
export async function chegadasNoPonto(db: Db, stopId: string, shapeIds: string[], contexto: ContextoOperacao, uso: "embarque" | "desembarque" = "embarque"): Promise<ChegadaApi[]> {
  const { instante: T } = contexto;
  const iso = (ms: number) => new Date(ms).toISOString();
  if (contexto.fonte === "ao_vivo") {
    const eta = await prepararEtaSmtr(db, contexto, shapeIds, horaLocal(T)).catch(() => null);
    if (!eta) return [];
    const [rede, info] = await Promise.all([redeEta(db, shapeIds), infoTracados(db, shapeIds)]);
    return eta.prever(rede, stopId, uso).flatMap((p) => {
      const m = info.get(p.shapeId);
      if (!m) return [];
      return [{
        ...m, idVeiculo: p.idVeiculo, idadeGpsS: p.idadeGpsS, gpsMudo: false, chegada: iso(p.chegada),
        min: iso(p.min), max: iso(p.max), minutos: Math.max(0, Math.round((p.chegada - T) / 60_000)),
        paradasRestantes: p.paradasRestantes,
      }];
    }).sort((a, b) => a.minutos - b.minutos);
  }
  const [r, trilhas, info] = await Promise.all([redeEta(db, shapeIds), trilhasRecentes(db, shapeIds, T), infoTracados(db, shapeIds)]);
  const out: ChegadaApi[] = [];
  for (const [idVeiculo, trilha] of trilhas) {
    const ultimo = trilha.at(-1);
    if (!ultimo?.shapeId) continue;
    const meta = info.get(ultimo.shapeId);
    if (!meta) continue;
    const idadeGpsS = Math.round((T - ultimo.t) / 1000);
    const base = { idVeiculo, shapeId: meta.shapeId, linha: meta.linha, destino: meta.destino, idadeGpsS };
    if (idadeGpsS > GPS_MUDO_S) {
      // Only worth showing when the stop is still ahead of the last known position.
      const semIdade = preverChegada(r, trilha, stopId, ultimo.t + 1000, { somenteEmbarque: uso === "embarque" });
      if (semIdade)
        out.push({ ...base, chegada: null, min: null, max: null, minutos: null, paradasRestantes: semIdade.paradasRestantes, gpsMudo: true });
      continue;
    }
    const p = preverChegada(r, trilha, stopId, T, { somenteEmbarque: uso === "embarque" });
    if (!p) continue;
    out.push({
      ...base,
      chegada: iso(p.chegada),
      min: iso(p.min),
      max: iso(p.max),
      minutos: Math.max(0, Math.round((p.chegada - T) / 60_000)),
      paradasRestantes: p.paradasRestantes,
      gpsMudo: false,
    });
  }
  return out.sort((a, b) => (a.minutos ?? Infinity) - (b.minutos ?? Infinity));
}

/**
 * Published alerts (#26), newest first: the operator accepted an "avisar"
 * recommendation or adjusted the text (`publicaAviso`). Only each triage's
 * latest decision counts, so a later rejection withdraws the alert. Filter by
 * stops and/or lines (line numbers, i.e. the event's `servico`); a row
 * matches when it hits either.
 */
export async function alertasPublicados(
  db: Db,
  /**
   * `fonte`: only alerts of that data source (ADR 0010). `T`: only alerts on
   * events detected by then (availability rule, #83); omit for all.
   */
  filtro: { fonte: Fonte; gtfsVersao?: string | null; stopIds?: string[]; servicos?: string[]; limite?: number; T?: number },
): Promise<AlertaApi[]> {
  if (filtro.fonte === "ao_vivo" && (!filtro.gtfsVersao || filtro.T === undefined)) return [];
  const rows = await db
    .selectDistinctOn([decisoes.triagemId], {
      id: decisoes.id,
      recomendacao: triagens.recomendacao,
      decisao: decisoes.decisaoHumana,
      tipo: eventos.tipo,
      servico: eventos.servico,
      stopId: eventos.stopId,
      textoFinal: decisoes.textoFinal,
      textoSugerido: triagens.textoSugerido,
      descricao: eventos.descricao,
      detectadoEm: eventos.detectadoEm,
      decididoEm: decisoes.decididoEm,
      operador: decisoes.operador,
      modal: eventos.modalSmtr,
      routeId: eventos.routeIdSmtr,
      gtfsVersao: eventos.gtfsVersao,
      retiradoEm: eventos.avisoRetiradoEm,
    })
    .from(decisoes)
    .innerJoin(triagens, eq(decisoes.triagemId, triagens.id))
    .innerJoin(eventos, eq(triagens.idEvento, eventos.idEvento))
    .where(and(eq(eventos.fonte, filtro.fonte),
      filtro.fonte === "ao_vivo" && filtro.gtfsVersao ? eq(eventos.gtfsVersao, filtro.gtfsVersao) : undefined,
      filtro.fonte === "ao_vivo" && filtro.T !== undefined ? lte(decisoes.decididoEm, new Date(filtro.T)) : undefined,
    ))
    .orderBy(decisoes.triagemId, desc(decisoes.decididoEm));

  const stops = filtro.stopIds && new Set(filtro.stopIds);
  const servicos = filtro.servicos && new Set(filtro.servicos);
  const semFiltro = !stops && !servicos;
  return rows
    .filter(publicaAviso)
    // The detector stores the whole replay at once: an alert on an event from the
    // clock's future must wait until the passenger's clock gets there.
    .filter((r) => filtro.T === undefined || r.detectadoEm.getTime() <= filtro.T)
    .sort((a, b) => b.decididoEm.getTime() - a.decididoEm.getTime())
    .filter((r) => {
      if (filtro.fonte === "ao_vivo") {
        if (!r.modal || !r.routeId || !r.gtfsVersao || !filtro.gtfsVersao || filtro.T === undefined) return false;
        if (servicos && !servicos.has(r.servico)) return false;
        const aprovadoEm = r.decididoEm.getTime();
        const existe = avisosAoVivoPublicos([{
          id: r.id, fonte: "ao_vivo", gtfsSha256: r.gtfsVersao, modal: r.modal, routeId: r.routeId,
          stopId: r.stopId, decisao: r.decisao, operadorId: r.operador, texto: r.textoFinal ?? r.textoSugerido ?? "",
          decididoEm: aprovadoEm, vigenteDesde: aprovadoEm, vigenteAte: aprovadoEm + VIGENCIA_AVISO_AO_VIVO_MS,
          retiradoEm: r.retiradoEm?.getTime() ?? null,
        }], {
          fonte: "ao_vivo", gtfsSha256: filtro.gtfsVersao, instante: filtro.T,
          linhas: r.stopId || !stops || servicos ? [{ modal: r.modal, routeId: r.routeId }] : [],
          stopIds: filtro.stopIds ?? (r.stopId ? [r.stopId] : []),
        });
        return existe.length > 0;
      }
      return semFiltro || (stops && r.stopId && stops.has(r.stopId)) || (servicos && servicos.has(r.servico));
    })
    .slice(0, filtro.limite ?? 50)
    .map((r) => ({
      id: r.id,
      tipo: r.tipo,
      servico: r.servico,
      stopId: r.stopId,
      texto: r.textoFinal ?? r.textoSugerido ?? r.descricao,
      publicadoEm: r.decididoEm.toISOString(),
    }));
}

/** Uniform 400 for invalid queries. */
export function erroConsulta(detalhes: unknown, mensagem = "Consulta inválida") {
  return Response.json({ erro: mensagem, detalhes }, { status: 400 });
}
