import { criarPolilinha, projetar, type Polilinha } from "./geo";
import { LIMIARES } from "./limiares";

type Linha = Record<string, string>;

/** A stop placed on a shape, at its distance along it. */
export type PontoNoTracado = { stopId: string; nome: string; seq: number; dist: number; lat: number; lon: number };

/** One `frequencies.txt` band, local service time in seconds (may exceed 24 h). */
export type Frequencia = { inicioS: number; fimS: number; intervaloS: number };

/** A GTFS shape with what the detector needs: line, stops in order, planned headway. */
export type Tracado = {
  shapeId: string;
  /** Line as the passenger sees it (`trip_short_name`), e.g. "371". */
  servico: string;
  directionId: number | null;
  /** `trip_headsign`: used as "sentido X" in descriptions. */
  destino: string;
  linha: Polilinha;
  pontos: PontoNoTracado[];
  /** Planned trip duration (first to last stop), seconds. */
  duracaoViagemS: number | null;
  /** Frequency bands of every trip on this shape, on the service day of the data. */
  frequencias: Frequencia[];
};

export type Gtfs = {
  tracados: Map<string, Tracado>;
  tracadosPorServico: Map<string, Tracado[]>;
};

export type TabelasGtfs = {
  stops: Iterable<Linha>;
  trips: Iterable<Linha>;
  stopTimes: Iterable<Linha>;
  shapes: Iterable<Linha>;
  frequencies: Iterable<Linha>;
  calendar: Iterable<Linha>;
};

/** "25:10:00" → seconds. */
export function segundosDoHorario(h: string): number {
  const [hh, mm, ss] = h.split(":").map(Number);
  return (hh ?? 0) * 3600 + (mm ?? 0) * 60 + (ss ?? 0);
}

/** `calendar.txt` columns by weekday, as `Date#getDay` numbers them (0 = Sunday). */
const COLUNAS_DIA = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

/** Services that run on a weekday (0 = Sunday … 6 = Saturday), from `calendar.txt`. */
export function servicosDoDia(calendar: Iterable<Linha>, diaSemana: number): Set<string> {
  const coluna = COLUNAS_DIA[diaSemana];
  if (!coluna) throw new Error(`Dia da semana inválido: ${diaSemana}`);
  const s = new Set<string>();
  for (const r of calendar) if (r[coluna] === "1") s.add(r.service_id!);
  return s;
}

/** Weekday (0 = Sunday) of an instant in Rio time (UTC−3, no daylight saving). */
export const diaSemanaNoRio = (ms: number) => new Date(ms - 3 * 3_600_000).getUTCDay();

/**
 * One representative trip per shape (one of the service day when there is),
 * whose `stop_times` give the stop order. Every trip of a shape has the same stops.
 */
export function escolherViagens(trips: Iterable<Linha>, doDia: Set<string>): Map<string, Linha> {
  const rep = new Map<string, Linha>();
  for (const t of trips) {
    const atual = rep.get(t.shape_id!);
    if (!atual || (!doDia.has(atual.service_id!) && doDia.has(t.service_id!))) rep.set(t.shape_id!, t);
  }
  return rep;
}

/**
 * Builds the detector's GTFS model from the feed's tables (rows as objects),
 * for the services of one weekday: the day of the GPS data being analysed.
 */
export function montarGtfs(tab: TabelasGtfs, diaSemana: number): Gtfs {
  const doDia = servicosDoDia(tab.calendar, diaSemana);
  const trips = [...tab.trips];
  const rep = escolherViagens(trips, doDia);
  const shapeDaViagemRep = new Map<string, string>();
  for (const [shape, t] of rep) shapeDaViagemRep.set(t.trip_id!, shape);
  const shapeDaViagemDoDia = new Map<string, string>();
  for (const t of trips) if (doDia.has(t.service_id!)) shapeDaViagemDoDia.set(t.trip_id!, t.shape_id!);

  const nomes = new Map<string, { nome: string; lat: number; lon: number }>();
  for (const s of tab.stops) {
    nomes.set(s.stop_id!, { nome: s.stop_name ?? "", lat: Number(s.stop_lat), lon: Number(s.stop_lon) });
  }

  const sequencia = new Map<string, { seq: number; stopId: string; chegadaS: number }[]>();
  for (const st of tab.stopTimes) {
    const shape = shapeDaViagemRep.get(st.trip_id!);
    if (!shape) continue;
    let l = sequencia.get(shape);
    if (!l) sequencia.set(shape, (l = []));
    l.push({ seq: Number(st.stop_sequence), stopId: st.stop_id!, chegadaS: segundosDoHorario(st.arrival_time ?? "0:0:0") });
  }

  const pontosShape = new Map<string, { seq: number; lat: number; lon: number }[]>();
  for (const r of tab.shapes) {
    let l = pontosShape.get(r.shape_id!);
    if (!l) pontosShape.set(r.shape_id!, (l = []));
    l.push({ seq: Number(r.shape_pt_sequence), lat: Number(r.shape_pt_lat), lon: Number(r.shape_pt_lon) });
  }

  const freq = new Map<string, Frequencia[]>();
  for (const f of tab.frequencies) {
    const shape = shapeDaViagemDoDia.get(f.trip_id!);
    if (!shape) continue;
    let l = freq.get(shape);
    if (!l) freq.set(shape, (l = []));
    l.push({
      inicioS: segundosDoHorario(f.start_time!),
      fimS: segundosDoHorario(f.end_time!),
      intervaloS: Number(f.headway_secs),
    });
  }

  const tracados = new Map<string, Tracado>();
  const tracadosPorServico = new Map<string, Tracado[]>();
  for (const [shapeId, t] of rep) {
    const pts = pontosShape.get(shapeId);
    if (!pts || pts.length < 2) continue;
    pts.sort((a, b) => a.seq - b.seq);
    const linha = criarPolilinha(pts);
    const seq = (sequencia.get(shapeId) ?? []).sort((a, b) => a.seq - b.seq);
    const tracado: Tracado = {
      shapeId,
      servico: t.trip_short_name ?? "",
      directionId: t.direction_id === "" || t.direction_id == null ? null : Number(t.direction_id),
      destino: t.trip_headsign ?? "",
      linha,
      pontos: colocarPontos(linha, seq, nomes),
      duracaoViagemS: seq.length >= 2 ? seq[seq.length - 1]!.chegadaS - seq[0]!.chegadaS : null,
      frequencias: freq.get(shapeId) ?? [],
    };
    tracados.set(shapeId, tracado);
    let l = tracadosPorServico.get(tracado.servico);
    if (!l) tracadosPorServico.set(tracado.servico, (l = []));
    l.push(tracado);
  }
  return { tracados, tracadosPorServico };
}

/** Places stops along the shape in order, like `pontos_no_shape` in the official script. */
function colocarPontos(
  linha: Polilinha,
  seq: { seq: number; stopId: string }[],
  nomes: Map<string, { nome: string; lat: number; lon: number }>,
): PontoNoTracado[] {
  const out: PontoNoTracado[] = [];
  let anterior: number | undefined;
  for (const s of seq) {
    const st = nomes.get(s.stopId);
    if (!st) continue;
    const pr = projetar(linha, st.lat, st.lon, anterior, [-50, 6000], 80);
    if (pr.afastamento > 80) continue;
    if (anterior !== undefined && pr.dist <= anterior) continue;
    out.push({ stopId: s.stopId, nome: st.nome, seq: s.seq, dist: pr.dist, lat: st.lat, lon: st.lon });
    anterior = pr.dist;
  }
  return out;
}

/** Local service-time seconds of an instant (Rio, UTC-3). */
export function segundosLocais(instanteMs: number, fusoS: number = LIMIARES.fusoS): number {
  const s = Math.floor(instanteMs / 1000) + fusoS;
  return ((s % 86_400) + 86_400) % 86_400;
}

/**
 * Planned headway on the shape at the instant, combining overlapping bands
 * (two trips every 10 min = one every 5 min). Null when nothing is planned.
 */
export function intervaloPlanejadoS(t: Pick<Tracado, "frequencias">, instanteMs: number): number | null {
  const s = segundosLocais(instanteMs);
  let taxa = 0;
  for (const f of t.frequencias) {
    if (f.intervaloS <= 0) continue;
    if ((s >= f.inicioS && s < f.fimS) || (s + 86_400 >= f.inicioS && s + 86_400 < f.fimS)) taxa += 1 / f.intervaloS;
  }
  return taxa > 0 ? 1 / taxa : null;
}
