/**
 * Operator map layers at an instant (#25): fleet, buses' slowdown per segment,
 * lack of service per stop and where the active incidents are.
 */
import { type TracadoCamada, RAZAO_FALTA_SERVICO, esperaPorPonto, lentidaoPorTrecho } from "@repo/camadas";
import {
  type Db,
  and,
  eq,
  gtfsHeadways,
  gtfsRoutes,
  gtfsShapes,
  gtfsStops,
  inArray,
  incidentes,
  lte,
  sql,
} from "@repo/db";
import { type PontoTracado, faixaLocal, projetar } from "@repo/eta";
import { comoContexto, type ConsultaOperacao } from "@repo/shared";
import { leituraPosicoes } from "./posicoes";
import { GPS_MUDO_S } from "@repo/shared";
import { horaLocal, redeEta, trilhasRecentes } from "./passageiro";
import { tracadosDosVeiculos, vincular } from "./vinculo";

/** Segments drawn as slow from this observed ÷ typical ratio. */
export const RAZAO_LENTO = 1.3;
const DESVIO_MAX_M = 150;

/** Cuts the polyline between two distances along the shape, as [lon, lat] pairs. */
function recortar(pontos: PontoTracado[], deM: number, ateM: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [lon, lat, d] of pontos) if (d >= deM && d <= ateM) out.push([lon, lat]);
  return out;
}

/** Planned headway (s) of every shape at an instant: requested day, else weekday. */
async function intervalos(db: Db, T: number) {
  const { dia, minutosDoDia } = horaLocal(T);
  const s = minutosDoDia * 60;
  const rows = await db
    .select({ shapeId: gtfsHeadways.shapeId, dia: gtfsHeadways.dia, headwayS: gtfsHeadways.headwayS })
    .from(gtfsHeadways)
    .where(and(lte(gtfsHeadways.inicioS, s), sql`${gtfsHeadways.fimS} > ${s}`));
  const m = new Map<string, number>();
  for (const r of rows) if (r.dia === dia || (!m.has(r.shapeId) && r.dia === "util")) m.set(r.shapeId, r.headwayS);
  return m;
}

export async function camadasDoMapa(db: Db, consulta: ConsultaOperacao) {
  const contexto = comoContexto(consulta), T = contexto.instante;
  const [rede, trilhas, headways, frota, incs] = await Promise.all([
    redeEta(db),
    trilhasRecentes(db, "todos", contexto),
    intervalos(db, T),
    leituraPosicoes(db).frota(contexto).then(ps => ps.map(p => ({ idVeiculo: p.idVeiculo, servico: p.servico,
      shapeId: p.shapeId, lat: p.latitude, lon: p.longitude, idadeS: p.idadeS, modal: p.modal ?? "onibus",
      vinculo: p.vinculo ?? "trip_id", registradoEm: p.registradoEm.toISOString() }))),
    db
      .select({
        id: incidentes.id,
        trecho: incidentes.trecho,
        tipo: incidentes.tipoPrincipal,
        servicos: incidentes.servicos,
        prioridade: incidentes.prioridade,
        status: incidentes.status,
      })
      .from(incidentes)
      // Availability rule (#56): only incidents that had started by T.
      .where(and(eq(incidentes.fonte, contexto.fonte), inArray(incidentes.status, ["aberto", "triado"]), lte(incidentes.janelaInicio, new Date(T)))),
  ]);
  const faixa = faixaLocal(T);
  // The map animates each bus along its shape: a wrong link draws it on another line (#142).
  const tracadosFrota = await tracadosDosVeiculos(db, frota.map((v) => v.shapeId));

  // Project each vehicle's recent track on its shape, following loops forward.
  const porShape = new Map<string, { idVeiculo: string; posicoes: { t: number; distM: number }[] }[]>();
  for (const [idVeiculo, trilha] of trilhas) {
    const shapeId = trilha.at(-1)?.shapeId;
    const tr = shapeId ? rede.tracado(shapeId) : undefined;
    if (!shapeId || !tr || (T - trilha.at(-1)!.t) / 1000 > GPS_MUDO_S) continue;
    const posicoes: { t: number; distM: number }[] = [];
    let anterior: number | undefined;
    for (const r of trilha) {
      if (r.shapeId !== shapeId) continue;
      const p = projetar(tr.pontos, r.lat, r.lon, anterior === undefined ? undefined : { minM: anterior - 300, maxM: anterior + 5000 });
      if (p.desvioM > DESVIO_MAX_M) continue;
      posicoes.push({ t: r.t, distM: p.distM });
      anterior = p.distM;
    }
    if (posicoes.length) porShape.set(shapeId, [...(porShape.get(shapeId) ?? []), { idVeiculo, posicoes }]);
  }

  const lentos: { shapeId: string; seqDe: number; razao: number; veiculos: number; coords: [number, number][] }[] = [];
  const esperas = new Map<string, { shapeId: string; esperaS: number; intervaloS: number; razao: number; fonte: string }[]>();
  // Every shape with planned service now: one with no bus on it at all is the
  // worst lack of service (trip that did not leave), not an absence of data.
  for (const shapeId of contexto.fonte === "demonstracao" ? new Set([...porShape.keys(), ...headways.keys()]) : []) {
    const tr = rede.tracado(shapeId);
    if (!tr) continue;
    const vs = porShape.get(shapeId) ?? [];
    const camada: TracadoCamada = {
      shapeId,
      paradas: tr.paradas,
      medianaS: tr.tempos(faixa).map((x) => x.medianaS),
      intervaloS: headways.get(shapeId) ?? null,
    };
    for (const l of lentidaoPorTrecho(camada, vs))
      if (l.razao >= RAZAO_LENTO)
        lentos.push({ ...l, coords: recortar(tr.pontos, tr.paradas[l.seqDe].distM, tr.paradas[l.seqDe + 1].distM) });
    for (const e of esperaPorPonto(camada, vs.map((v) => v.posicoes.at(-1)!.distM)))
      if (e.razao >= RAZAO_FALTA_SERVICO) esperas.set(e.stopId, [...(esperas.get(e.stopId) ?? []), e]);
  }

  // Stop names, line numbers and incident locations in two lookups.
  const stopIds = [...new Set([...esperas.keys(), ...incs.map((i) => i.trecho)])];
  const shapeIds = [...new Set([...[...esperas.values()].flat().map((e) => e.shapeId), ...incs.map((i) => i.trecho)])];
  const [pontos, linhas] = await Promise.all([
    stopIds.length
      ? db
          .select({ stopId: gtfsStops.stopId, nome: gtfsStops.stopName, lat: gtfsStops.lat, lon: gtfsStops.lon })
          .from(gtfsStops)
          .where(inArray(gtfsStops.stopId, stopIds))
      : Promise.resolve([]),
    shapeIds.length
      ? db
          .select({ shapeId: gtfsShapes.shapeId, linha: gtfsRoutes.shortName })
          .from(gtfsShapes)
          .innerJoin(gtfsRoutes, eq(gtfsShapes.routeId, gtfsRoutes.routeId))
          .where(inArray(gtfsShapes.shapeId, shapeIds))
      : Promise.resolve([]),
  ]);
  const ponto = new Map(pontos.map((p) => [p.stopId, p]));
  const linha = new Map(linhas.map((l) => [l.shapeId, l.linha]));

  const faltaServico = [...esperas]
    .flatMap(([stopId, es]) => {
      const p = ponto.get(stopId);
      if (!p) return [];
      return [
        {
          ...p,
          razao: Math.max(...es.map((e) => e.razao)),
          linhas: es.map((e) => ({
            shapeId: e.shapeId,
            linha: linha.get(e.shapeId) ?? e.shapeId,
            esperaMin: Math.round(e.esperaS / 60),
            intervaloMin: Math.round(e.intervaloS / 60),
            fonte: e.fonte,
          })),
        },
      ];
    })
    .sort((a, b) => b.razao - a.razao);

  const incidentesNoMapa = incs.flatMap((i) => {
    const p = ponto.get(i.trecho);
    const tr = p ? undefined : rede.tracado(i.trecho);
    const onde = p ? { lat: p.lat, lon: p.lon } : tr ? { lat: tr.pontos[0][1], lon: tr.pontos[0][0] } : null;
    return onde ? [{ ...i, ...onde, local: p?.nome ?? (linha.get(i.trecho) ? `Linha ${linha.get(i.trecho)}` : i.trecho) }] : [];
  });

  return {
    fonte: contexto.fonte,
    instante: new Date(T).toISOString(),
    veiculos: frota.map((v) => {
      const validado = vincular(v, tracadosFrota);
      return { ...v, shapeId: validado.shapeId, vinculo: validado.shapeId ? v.vinculo : "sem_tracado", gpsMudo: v.idadeS > GPS_MUDO_S };
    }),
    lentos,
    faltaServico,
    incidentes: incidentesNoMapa.sort((a, b) => b.prioridade - a.prioridade),
  };
}

export type CamadasDoMapa = Awaited<ReturnType<typeof camadasDoMapa>>;
