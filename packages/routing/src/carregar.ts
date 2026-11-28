/**
 * Loads the routing graph from Neon in a handful of bulk queries and caches it
 * per function instance (ADR 0007), one entry per day type + 15-min slot.
 */
import {
  type Db,
  FAIXA_TODAS,
  MIN_N_FAIXA,
  MIN_N_TODAS,
  and,
  asc,
  eq,
  faixaDoMinuto,
  gtfsHeadways,
  gtfsRoutes,
  gtfsShapeStops,
  gtfsShapes,
  gtfsStops,
  inArray,
  lte,
  sql,
  tracadoVelocidades,
  trechoTempos,
} from "@repo/db";
import { type GrafoPronto, type Ponto, type Tracado, montarGrafo } from "./grafo";

export type Dia = "util" | "sabado" | "domingo";

/** Used only for shapes with no `frequencies` row at all (schedule-based trips). */
export const INTERVALO_SEM_FREQUENCIA_S = 20 * 60;

type Estatico = {
  pontos: Ponto[];
  tracados: { shapeId: string; linha: string; destino: string | null; paradas: string[]; distM: number[] }[];
};

let estatico: Promise<Estatico> | undefined;
const cache = new Map<string, Promise<GrafoPronto>>();
const MAX_CACHE = 6;

async function carregarEstatico(db: Db): Promise<Estatico> {
  const [pontos, shapes, seqs] = await Promise.all([
    db
      .select({ stopId: gtfsStops.stopId, nome: gtfsStops.stopName, lat: gtfsStops.lat, lon: gtfsStops.lon })
      .from(gtfsStops)
      .where(eq(gtfsStops.locationType, 0)),
    db
      .select({ shapeId: gtfsShapes.shapeId, linha: gtfsRoutes.shortName, destino: gtfsShapes.headsign })
      .from(gtfsShapes)
      .innerJoin(gtfsRoutes, eq(gtfsShapes.routeId, gtfsRoutes.routeId)),
    db
      .select({ shapeId: gtfsShapeStops.shapeId, stopId: gtfsShapeStops.stopId, distM: gtfsShapeStops.distM })
      .from(gtfsShapeStops)
      .orderBy(asc(gtfsShapeStops.shapeId), asc(gtfsShapeStops.seq)),
  ]);
  const porShape = new Map<string, { paradas: string[]; distM: number[] }>();
  for (const s of seqs) {
    let e = porShape.get(s.shapeId);
    if (!e) porShape.set(s.shapeId, (e = { paradas: [], distM: [] }));
    e.paradas.push(s.stopId);
    e.distM.push(s.distM);
  }
  return {
    pontos,
    tracados: shapes
      .filter((s) => (porShape.get(s.shapeId)?.paradas.length ?? 0) >= 2)
      .map((s) => ({ ...s, ...porShape.get(s.shapeId)! })),
  };
}

async function carregarDinamico(db: Db, base: Estatico, dia: Dia, minutosDoDia: number): Promise<GrafoPronto> {
  const faixa = faixaDoMinuto(minutosDoDia);
  const segundos = minutosDoDia * 60;
  const [headways, comFrequencia, tempos, vels] = await Promise.all([
    db
      .select({ shapeId: gtfsHeadways.shapeId, dia: gtfsHeadways.dia, headwayS: gtfsHeadways.headwayS })
      .from(gtfsHeadways)
      .where(and(lte(gtfsHeadways.inicioS, segundos), sql`${gtfsHeadways.fimS} > ${segundos}`)),
    db.selectDistinct({ shapeId: gtfsHeadways.shapeId }).from(gtfsHeadways),
    db
      .select({
        shapeId: trechoTempos.shapeId,
        seqDe: trechoTempos.seqDe,
        faixaMin: trechoTempos.faixaMin,
        medianaS: trechoTempos.medianaS,
        n: trechoTempos.n,
      })
      .from(trechoTempos)
      .where(inArray(trechoTempos.faixaMin, [faixa, FAIXA_TODAS])),
    db
      .select()
      .from(tracadoVelocidades)
      .where(inArray(tracadoVelocidades.faixaMin, [faixa, FAIXA_TODAS])),
  ]);

  const intervalo = new Map<string, number>();
  for (const h of headways) {
    const atual = intervalo.get(h.shapeId);
    // Prefer the requested day; fall back to the weekday schedule.
    if (h.dia === dia || (atual === undefined && h.dia === "util")) intervalo.set(h.shapeId, h.headwayS);
  }
  const temFrequencia = new Set(comFrequencia.map((c) => c.shapeId));

  const tempo = new Map<string, number>();
  for (const t of tempos) {
    const ok = t.faixaMin === faixa ? t.n >= MIN_N_FAIXA : t.n >= MIN_N_TODAS;
    if (!ok) continue;
    const chave = `${t.shapeId}|${t.seqDe}`;
    if (t.faixaMin === faixa || !tempo.has(chave)) tempo.set(chave, t.medianaS);
  }
  const velTracado = new Map<string, number>();
  for (const v of vels) {
    if (v.faixaMin === faixa && v.n >= MIN_N_FAIXA) velTracado.set(v.shapeId, v.medianaMps);
    else if (v.faixaMin === FAIXA_TODAS && !velTracado.has(v.shapeId)) velTracado.set(v.shapeId, v.medianaMps);
  }
  const todas = vels.filter((v) => v.faixaMin === FAIXA_TODAS).map((v) => v.medianaMps).sort((a, b) => a - b);
  const velRede = todas.length ? todas[Math.floor(todas.length / 2)] : 5;

  const tracados: Tracado[] = base.tracados.map((tr) => {
    const mps = velTracado.get(tr.shapeId) ?? velRede;
    const tempoTrechoS = tr.paradas.slice(0, -1).map((_, i) => {
      const obs = tempo.get(`${tr.shapeId}|${i}`);
      if (obs !== undefined) return obs;
      return Math.max(0, tr.distM[i + 1] - tr.distM[i]) / mps;
    });
    const intervaloS =
      intervalo.get(tr.shapeId) ?? (temFrequencia.has(tr.shapeId) ? null : INTERVALO_SEM_FREQUENCIA_S);
    return { shapeId: tr.shapeId, linha: tr.linha, destino: tr.destino, intervaloS, paradas: tr.paradas, tempoTrechoS };
  });

  return montarGrafo(base.pontos, tracados);
}

/** The routing graph for a day type and time of day (minutes since local midnight). */
export function carregarGrafo(db: Db, { dia, minutosDoDia }: { dia: Dia; minutosDoDia: number }) {
  const chave = `${dia}|${faixaDoMinuto(minutosDoDia)}`;
  let g = cache.get(chave);
  if (!g) {
    estatico ??= carregarEstatico(db).catch((e) => {
      estatico = undefined;
      throw e;
    });
    g = estatico.then((base) => carregarDinamico(db, base, dia, minutosDoDia));
    g.catch(() => cache.delete(chave));
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
    cache.set(chave, g);
  }
  return g;
}
