/**
 * Recurrence report over the available Saturdays (#61, ADR 0006 row 9).
 * Deterministic code, no agent: the same event type on the same line and
 * stop, counted by day. Suggestions are requests for a supervisor to decide,
 * never an automatic action.
 */
import type { TipoEvento } from "./tipos";

export type EventoDoDia = {
  /** Local date YYYY-MM-DD. */
  dia: string;
  tipo: TipoEvento;
  servico: string;
  stopId: string | null;
  /** Minutes since local midnight when it was detected. */
  minutoLocal: number;
};

export type Recorrencia = {
  servico: string;
  /** Stop id, or null for line-level events (e.g. a trip that did not leave). */
  stopId: string | null;
  tipo: TipoEvento;
  /** Days (of `totalDias`) with at least one event, sorted. */
  dias: string[];
  totalDias: number;
  eventos: number;
  /** Local time window covering the events, in minutes since midnight, on 15-min slots: [615, 660] = 10h15 to 11h. */
  faixa: [number, number];
  /** Text for a supervisor, only for recurring service gaps. */
  sugestao: string | null;
};

const SLOT_MIN = 15;

/** Minutes since midnight as Brazilian short time: 600 → "10h", 615 → "10h15". */
export function horaDaFaixa(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

/** A pattern is recurring from this share of the available days on. */
export const FRACAO_RECORRENTE = 0.5;

const SUGERE: Partial<Record<TipoEvento, string>> = {
  buraco: "reforço de frota",
  viagem_nao_saiu: "conferir a partida das viagens com a operadora",
  atraso: "ajuste de intervalo ou de tempo de viagem",
  comboio: "ajuste de intervalo (regularidade)",
};

/**
 * Groups events by line + stop + type over the days in `dias` (every
 * available Saturday, even days without events) and keeps the patterns seen
 * on at least two days, most recurring first.
 */
export function recorrencias(eventos: EventoDoDia[], dias: string[], nomeDoPonto = (id: string) => id): Recorrencia[] {
  const total = dias.length;
  const grupos = new Map<string, EventoDoDia[]>();
  for (const e of eventos) {
    const k = `${e.servico}|${e.stopId ?? ""}|${e.tipo}`;
    grupos.set(k, [...(grupos.get(k) ?? []), e]);
  }
  const out: Recorrencia[] = [];
  for (const evs of grupos.values()) {
    const ds = [...new Set(evs.map((e) => e.dia))].sort();
    if (ds.length < 2) continue;
    const minutos = evs.map((e) => e.minutoLocal);
    // 15-minute slots: whole hours stretched 11:01 into "até 12h", after the data ends (11h30).
    const faixa: [number, number] = [
      Math.floor(Math.min(...minutos) / SLOT_MIN) * SLOT_MIN,
      Math.ceil(Math.max(...minutos) / SLOT_MIN) * SLOT_MIN,
    ];
    if (faixa[1] === faixa[0]) faixa[1] += SLOT_MIN;
    const { servico, stopId, tipo } = evs[0];
    const recorrente = ds.length / total >= FRACAO_RECORRENTE;
    const acao = SUGERE[tipo];
    out.push({
      servico,
      stopId,
      tipo,
      dias: ds,
      totalDias: total,
      eventos: evs.length,
      faixa,
      sugestao:
        recorrente && acao
          ? `Pedir ao superior: ${acao} na linha ${servico}${stopId ? ` (ponto ${nomeDoPonto(stopId)})` : ""} entre ${horaDaFaixa(faixa[0])} e ${horaDaFaixa(faixa[1])}, aos sábados.`
          : null,
    });
  }
  return out.sort((a, b) => b.dias.length - a.dias.length || b.eventos - a.eventos || a.servico.localeCompare(b.servico));
}
