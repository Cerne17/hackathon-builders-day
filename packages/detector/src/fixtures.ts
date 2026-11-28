/**
 * Small synthetic GTFS + GPS for the tests: line "100", a straight 5 km
 * east-west street at lat -22.9, a stop every 500 m, a bus every 10 min.
 */
import type { Posicao } from "@repo/gps";
import { montarGtfs, type Gtfs } from "./gtfs";

const LAT0 = -22.9;
const KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
const KY = 110_540;
export const LON0 = -43.3;
export const COMPRIMENTO_M = 5000;

/** lat/lon of a point `distM` along the street, `norteM` north of it. */
export const ponto = (distM: number, norteM = 0) => ({ lat: LAT0 + norteM / KY, lon: LON0 + distM / KX });

/** 13:00Z on the case date = 10:00 in Rio. */
export const T0 = Date.parse("2026-01-03T13:00:00Z");
export const MIN = 60_000;

export function gtfsDeTeste(opcoes: { intervaloS?: number; outroTracadoNorteM?: number } = {}): Gtfs {
  const intervalo = opcoes.intervaloS ?? 600;
  const shapes: Record<string, string>[] = [];
  for (let i = 0; i <= 50; i++) {
    const p = ponto(i * 100);
    shapes.push({ shape_id: "s-leste", shape_pt_sequence: String(i), shape_pt_lat: String(p.lat), shape_pt_lon: String(p.lon) });
    const q = ponto((50 - i) * 100, 30);
    shapes.push({ shape_id: "s-oeste", shape_pt_sequence: String(i), shape_pt_lat: String(q.lat), shape_pt_lon: String(q.lon) });
  }
  if (opcoes.outroTracadoNorteM != null) {
    for (let i = 0; i <= 50; i++) {
      const p = ponto(i * 100, opcoes.outroTracadoNorteM);
      shapes.push({ shape_id: "s-variante", shape_pt_sequence: String(i), shape_pt_lat: String(p.lat), shape_pt_lon: String(p.lon) });
    }
  }
  const stops: Record<string, string>[] = [];
  const stopTimes: Record<string, string>[] = [];
  for (let i = 0; i <= 10; i++) {
    const p = ponto(i * 500);
    stops.push({ stop_id: `P${i}`, stop_name: `Ponto ${i}`, stop_lat: String(p.lat), stop_lon: String(p.lon) });
    const min = String(i * 3).padStart(2, "0");
    stopTimes.push({ trip_id: "v-leste", stop_sequence: String(i), stop_id: `P${i}`, arrival_time: `00:${min}:00` });
  }
  const trips = [
    { trip_id: "v-leste", service_id: "S_REG", trip_short_name: "100", trip_headsign: "Leste", direction_id: "0", shape_id: "s-leste" },
    { trip_id: "v-oeste", service_id: "S_REG", trip_short_name: "100", trip_headsign: "Oeste", direction_id: "1", shape_id: "s-oeste" },
  ];
  if (opcoes.outroTracadoNorteM != null) {
    trips.push({ trip_id: "v-var", service_id: "S_REG", trip_short_name: "100", trip_headsign: "Leste", direction_id: "0", shape_id: "s-variante" });
  }
  return montarGtfs({
    calendar: [{ service_id: "S_REG", saturday: "1" }],
    trips,
    stops,
    stopTimes,
    shapes,
    frequencies: [
      { trip_id: "v-leste", start_time: "09:00:00", end_time: "12:00:00", headway_secs: String(intervalo) },
      { trip_id: "v-oeste", start_time: "09:00:00", end_time: "12:00:00", headway_secs: String(intervalo) },
    ],
  }, 6);
}

/** A cleaned position; received in the minute it was taken. */
export function pos(idVeiculo: string, t: number, distM: number, o: { norteM?: number; shapeId?: string | null; servico?: string } = {}): Posicao {
  const p = ponto(distM, o.norteM ?? 0);
  return {
    idVeiculo,
    servico: o.servico ?? "100",
    sentido: "ida",
    shapeId: o.shapeId === undefined ? "s-leste" : o.shapeId,
    lat: p.lat,
    lon: p.lon,
    velocidade: 30,
    registradoEm: t,
    recebidoEm: Math.floor(t / MIN) * MIN,
  };
}

/** Readings every 15 s of a bus driving east at `mPorMin`, from `inicio` (ms) for `duracaoMin`. */
export function viagem(idVeiculo: string, inicio: number, duracaoMin: number, o: { mPorMin?: number; desde?: number } = {}): Posicao[] {
  const v = o.mPorMin ?? 500;
  const out: Posicao[] = [];
  for (let s = 0; s <= duracaoMin * 60; s += 15) {
    const d = (o.desde ?? 0) + (v * s) / 60;
    if (d > COMPRIMENTO_M) break;
    out.push(pos(idVeiculo, inicio + s * 1000, d));
  }
  return out;
}
