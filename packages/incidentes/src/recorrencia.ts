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
  /** Hour range (local) covering the events, e.g. [10, 11] = between 10h and 11h. */
  faixaHoras: [number, number];
  /** Text for a supervisor, only for recurring service gaps. */
  sugestao: string | null;
};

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
    const faixaHoras: [number, number] = [Math.floor(Math.min(...minutos) / 60), Math.ceil(Math.max(...minutos) / 60)];
    if (faixaHoras[1] === faixaHoras[0]) faixaHoras[1] += 1;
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
      faixaHoras,
      sugestao:
        recorrente && acao
          ? `Pedir ao superior: ${acao} na linha ${servico}${stopId ? ` (ponto ${nomeDoPonto(stopId)})` : ""} entre ${faixaHoras[0]}h e ${faixaHoras[1]}h, aos sábados.`
          : null,
    });
  }
  return out.sort((a, b) => b.dias.length - a.dias.length || b.eventos - a.eventos || a.servico.localeCompare(b.servico));
}
