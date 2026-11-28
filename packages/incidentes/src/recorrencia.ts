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

const NOS_DIAS = ["aos domingos", "às segundas", "às terças", "às quartas", "às quintas", "às sextas", "aos sábados"];

/**
 * When a pattern repeats, in words: "aos sábados" when every compared day is
 * the same weekday, otherwise "nos dias analisados". Days are local ISO dates.
 */
export function quandoSeRepete(dias: string[]) {
  const semana = new Set(dias.map((d) => new Date(`${d}T12:00:00Z`).getUTCDay()));
  return semana.size === 1 ? NOS_DIAS[[...semana][0]] : "nos dias analisados";
}

const SUGERE: Partial<Record<TipoEvento, string>> = {
  buraco: "reforço de frota",
  viagem_nao_saiu: "conferir a partida das viagens com a operadora",
  atraso: "ajuste de intervalo ou de tempo de viagem",
  comboio: "ajuste de intervalo (regularidade)",
};

/**
 * Groups events by line + stop + type over the days in `dias` (every
 * day compared, any weekday, even days without events) and keeps the patterns seen
 * on at least two days, most recurring first.
 */
export function recorrencias(eventos: EventoDoDia[], dias: string[], nomeDoPonto = (id: string) => id): Recorrencia[] {
  const total = dias.length;
  const quando = quandoSeRepete(dias);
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
    // 15-minute slots around the events' local times.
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
          ? `Pedir ao superior: ${acao} na linha ${servico}${stopId ? ` (ponto ${nomeDoPonto(stopId)})` : ""} entre ${horaDaFaixa(faixa[0])} e ${horaDaFaixa(faixa[1])}, ${quando}.`
          : null,
    });
  }
  return out.sort((a, b) => b.dias.length - a.dias.length || b.eventos - a.eventos || a.servico.localeCompare(b.servico));
}

/** Who acts on a recurring line-level pattern: the report only asks, a person decides. */
export type Destinatario = "superior" | "dados" | "operadora";

const ACAO_DA_LINHA: Record<TipoEvento, { para: Destinatario; texto: string }> = {
  buraco: { para: "superior", texto: "reforço de frota" },
  viagem_nao_saiu: { para: "operadora", texto: "conferir a partida das viagens" },
  atraso: { para: "superior", texto: "ajuste de intervalo ou de tempo de viagem" },
  comboio: { para: "superior", texto: "ajuste de intervalo (regularidade)" },
  // A detour on most of the days compared is the route the bus really runs: the GTFS shape is stale.
  desvio: { para: "dados", texto: "revisar o traçado da linha no GTFS (o ônibus faz outro caminho de forma recorrente)" },
  gps_mudo: { para: "operadora", texto: "verificar os equipamentos de GPS da frota" },
};

export type LinhaCronica = {
  servico: string;
  /** Events per day, aligned with `dias` of the panorama (0 = no event). */
  porDia: number[];
  diasComEvento: number;
  eventos: number;
  tipoPrincipal: TipoEvento;
  /** Share of the line's events that are `tipoPrincipal`, 0..1. */
  fracaoPrincipal: number;
  acao: { para: Destinatario; texto: string } | null;
};

export type PontoCritico = {
  stopId: string;
  porDia: number[];
  diasComEvento: number;
  eventos: number;
  /** Distinct lines with events at the stop, sorted. */
  servicos: string[];
  tipos: TipoEvento[];
};

export type Panorama = {
  dias: string[];
  eventos: number;
  tipos: TipoEvento[];
  /** Events per type per day: `porTipoDia[tipo][i]` for `dias[i]`. */
  porTipoDia: Record<string, number[]>;
  /** 15-minute slots (minutes since midnight) and events per type per slot. */
  faixas: number[];
  porTipoFaixa: Record<string, number[]>;
  linhasAfetadas: number;
  /** Lines with events on every available day. */
  linhasEmTodosOsDias: number;
  /** Share of all events in the 10 most affected lines, 0..1. */
  fracaoTop10: number;
  linhas: LinhaCronica[];
  /** Stops hit by 2+ lines on 2+ days: a stretch problem rather than a line problem. */
  pontos: PontoCritico[];
};

const TOP = 10;
/** A whole line is chronic, and worth a request, from this share of the days on (4 of 5 Saturdays). */
export const FRACAO_CRONICA = 0.8;

/**
 * Aggregates for the recurrence dashboard: when (type × day, type × slot),
 * which lines keep coming back and which stops collect several lines.
 * Deterministic and cheap: a few thousand events at most.
 */
export function panoramaDeRecorrencia(eventos: EventoDoDia[], dias: string[]): Panorama {
  const idx = new Map(dias.map((d, i) => [d, i]));
  const zeros = () => dias.map(() => 0);
  const contagemTipo = new Map<TipoEvento, number>();
  for (const e of eventos) contagemTipo.set(e.tipo, (contagemTipo.get(e.tipo) ?? 0) + 1);
  const tipos = [...contagemTipo.keys()].sort((a, b) => contagemTipo.get(b)! - contagemTipo.get(a)! || a.localeCompare(b));

  const minutos = eventos.map((e) => Math.floor(e.minutoLocal / SLOT_MIN) * SLOT_MIN);
  const faixas: number[] = [];
  if (minutos.length) for (let m = Math.min(...minutos); m <= Math.max(...minutos); m += SLOT_MIN) faixas.push(m);
  const fIdx = new Map(faixas.map((f, i) => [f, i]));

  const porTipoDia: Record<string, number[]> = Object.fromEntries(tipos.map((t) => [t, zeros()]));
  const porTipoFaixa: Record<string, number[]> = Object.fromEntries(tipos.map((t) => [t, faixas.map(() => 0)]));
  const linhas = new Map<string, { porDia: number[]; tipos: Map<TipoEvento, number> }>();
  const pontos = new Map<string, { porDia: number[]; servicos: Set<string>; tipos: Set<TipoEvento> }>();

  eventos.forEach((e, k) => {
    const d = idx.get(e.dia);
    if (d === undefined) return;
    porTipoDia[e.tipo][d]++;
    porTipoFaixa[e.tipo][fIdx.get(minutos[k])!]++;
    const l = linhas.get(e.servico) ?? { porDia: zeros(), tipos: new Map() };
    l.porDia[d]++;
    l.tipos.set(e.tipo, (l.tipos.get(e.tipo) ?? 0) + 1);
    linhas.set(e.servico, l);
    if (e.stopId) {
      const p = pontos.get(e.stopId) ?? { porDia: zeros(), servicos: new Set(), tipos: new Set() };
      p.porDia[d]++;
      p.servicos.add(e.servico);
      p.tipos.add(e.tipo);
      pontos.set(e.stopId, p);
    }
  });

  const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const comEvento = (xs: number[]) => xs.filter((x) => x > 0).length;
  const listaLinhas: LinhaCronica[] = [...linhas].map(([servico, l]) => {
    const [tipoPrincipal, n] = [...l.tipos].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    const eventosDaLinha = soma(l.porDia);
    const diasComEvento = comEvento(l.porDia);
    return {
      servico,
      porDia: l.porDia,
      diasComEvento,
      eventos: eventosDaLinha,
      tipoPrincipal,
      fracaoPrincipal: n / eventosDaLinha,
      acao: diasComEvento / dias.length >= FRACAO_CRONICA && diasComEvento >= 2 ? ACAO_DA_LINHA[tipoPrincipal] : null,
    };
  });
  listaLinhas.sort((a, b) => b.diasComEvento - a.diasComEvento || b.eventos - a.eventos || a.servico.localeCompare(b.servico));
  const porVolume = [...listaLinhas].sort((a, b) => b.eventos - a.eventos);

  const listaPontos: PontoCritico[] = [...pontos]
    .map(([stopId, p]) => ({
      stopId,
      porDia: p.porDia,
      diasComEvento: comEvento(p.porDia),
      eventos: soma(p.porDia),
      servicos: [...p.servicos].sort(),
      tipos: [...p.tipos].sort(),
    }))
    .filter((p) => p.servicos.length >= 2 && p.diasComEvento >= 2)
    .sort((a, b) => b.diasComEvento - a.diasComEvento || b.servicos.length - a.servicos.length || b.eventos - a.eventos || a.stopId.localeCompare(b.stopId));

  return {
    dias,
    eventos: eventos.length,
    tipos,
    porTipoDia,
    faixas,
    porTipoFaixa,
    linhasAfetadas: linhas.size,
    linhasEmTodosOsDias: listaLinhas.filter((l) => dias.length > 0 && l.diasComEvento === dias.length).length,
    fracaoTop10: eventos.length ? soma(porVolume.slice(0, TOP).map((l) => l.eventos)) / eventos.length : 0,
    linhas: listaLinhas,
    pontos: listaPontos,
  };
}
