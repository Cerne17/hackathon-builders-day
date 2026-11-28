import bindings from "gtfs-realtime-bindings";
import { criarLimpador, projetar, distanciaM, LIMITES, type Posicao } from "@repo/gps";
import { type Catalogo, type Forma, type Modal, type PosicaoSmtr, type Snapshot, type Vinculo } from "./tipos";

const own = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
function inteiro(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(String(v));
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

/** No HTTP or hidden state: a captured feed can be replayed deterministically. */
export function decodificar(bytes: Uint8Array, modal: Modal, recebidoEm: number, catalogo: Catalogo, anteriores: Posicao[] = []): Snapshot {
  if (!Number.isFinite(recebidoEm) || !catalogo.versao) throw new Error("Contexto de coleta inválido");
  let feed: ReturnType<typeof bindings.transit_realtime.FeedMessage.decode>;
  try { feed = bindings.transit_realtime.FeedMessage.decode(bytes); }
  catch { throw new Error("Feed GTFS-Realtime inválido"); }
  const cab = feed.header;
  const timestamp = cab && own(cab, "timestamp") ? inteiro(cab.timestamp) : null;
  if (!cab || cab.gtfsRealtimeVersion !== "2.0" || cab.incrementality !== 0 || timestamp === null || timestamp === 0) {
    throw new Error("Cabeçalho GTFS-Realtime não suportado (exige 2.0 FULL_DATASET com timestamp)");
  }
  const publicadoEm = timestamp * 1000;
  if (publicadoEm > recebidoEm + 60_000 || recebidoEm - publicadoEm > 5 * 60_000) throw new Error("Feed fora da janela de atualização");
  const porTrip = new Map(catalogo.viagens.map(v => [v.tripId, v]));
  const porShape = new Map(catalogo.formas.map(f => [f.shapeId, f]));
  const candidatos = new Map<string, Forma[]>();
  for (const f of catalogo.formas) {
    if (f.directionId === null) continue;
    const k = `${f.routeId}|${f.directionId}`;
    candidatos.set(k, [...(candidatos.get(k) ?? []), f]);
  }
  const descartes: Record<string, number> = {};
  const rejeitar = (r: string) => { descartes[r] = (descartes[r] ?? 0) + 1; };
  const limpar = criarLimpador();
  const ancoras = new Map(anteriores.map(p => [p.idVeiculo, p]));
  const ultima = new Map<string, PosicaoSmtr>();
  const vistos = new Set<string>();
  // Processing newest first prevents an out-of-order duplicate moving the snapshot back.
  const entidades = [...feed.entity].sort((a, b) => (inteiro(b.vehicle?.timestamp) ?? 0) - (inteiro(a.vehicle?.timestamp) ?? 0));
  for (const e of entidades) {
    if (e.isDeleted || !e.vehicle) { rejeitar("sem_veiculo"); continue; }
    const v = e.vehicle, p = v.position, id = v.vehicle?.id?.trim();
    const t = own(v, "timestamp") ? inteiro(v.timestamp) : null;
    if (!id || !p || !own(p, "latitude") || !own(p, "longitude") || t === null || t === 0 || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) {
      rejeitar("campos_ausentes"); continue;
    }
    if (!Number.isSafeInteger(t * 1000) || t * 1000 > recebidoEm + 60_000 || recebidoEm - t * 1000 > 600_000) { rejeitar("relogio_errado"); continue; }
    const idVeiculo = `smtr:${modal}:${id}`;
    if (vistos.has(idVeiculo)) { rejeitar("duplicado"); continue; }
    vistos.add(idVeiculo);
    const ant = ancoras.get(idVeiculo), dt = ant ? t * 1000 - ant.registradoEm : null;
    if (dt !== null && dt < 0) { rejeitar("observacao_regrediu"); continue; }
    if (ant && dt !== null && ((dt === 0 && distanciaM(ant.lat, ant.lon, p.latitude, p.longitude) > 1) ||
      (dt > 0 && distanciaM(ant.lat, ant.lon, p.latitude, p.longitude) / dt * 3600 > LIMITES.saltoKmh))) {
      rejeitar("salto_impossivel"); continue;
    }
    const routeId = v.trip?.routeId || null, tripId = v.trip?.tripId || null;
    const directionId = v.trip && own(v.trip, "directionId") ? inteiro(v.trip.directionId) : null;
    let forma: Forma | undefined;
    let vinculo: Vinculo = "sem_tracado";
    const trip = tripId ? porTrip.get(tripId) : undefined;
    if (trip) {
      if ((routeId && trip.routeId !== routeId) || (directionId !== null && trip.directionId !== directionId)) vinculo = "incompativel";
      else { forma = porShape.get(trip.shapeId); vinculo = forma ? "trip_id" : "sem_tracado"; }
    } else if (routeId && directionId !== null) {
      const fs = candidatos.get(`${routeId}|${directionId}`) ?? [];
      if (fs.length === 1) { forma = fs[0]; vinculo = "linha_sentido"; }
      else if (fs.length > 1) vinculo = "ambiguo";
    }
    // No nearby route guessing: one reported line/direction and spatial validation.
    if (forma && projetar(forma.pontos, p.latitude, p.longitude).desvioM > 150) { vinculo = "fora_tracado"; forma = undefined; }
    const linha = forma?.linha ?? catalogo.formas.find(f => f.routeId === routeId)?.linha ?? null;
    const speed = own(p, "speed") && p.speed != null ? p.speed * 3.6 : null;
    const pos = limpar.processar({
      id_veiculo: idVeiculo, modo: modal, servico: linha,
      sentido: directionId === null ? null : String(directionId), latitude: p.latitude, longitude: p.longitude,
      velocidade: speed, route_id: routeId, trip_id: tripId, shape_id: forma?.shapeId ?? null,
      direction_id: directionId, datetime: new Date(t * 1000).toISOString(),
    }, new Date(recebidoEm).toISOString());
    if (typeof pos === "string") { rejeitar(pos); continue; }
    ultima.set(idVeiculo, { ...pos, modal, idOriginal: id, routeId, tripId, directionId, publicadoEm, versaoGtfs: catalogo.versao, vinculo });
  }
  if (!ultima.size) throw new Error("Feed sem posições utilizáveis; preservar último snapshot");
  return { modal, publicadoEm, recebidoEm, versaoGtfs: catalogo.versao, posicoes: [...ultima.values()], descartes };
}
