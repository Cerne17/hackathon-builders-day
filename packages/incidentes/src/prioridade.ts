import type { EventoAgrupavel, TipoEvento } from "./tipos";

/**
 * Every knob of the incident ranking, in one place.
 *
 * prioridade = pesoTipo × fatorLinhas × fatorConfianca
 *
 * - `pesoTipo`: weight of the most severe event type in the incident. Types
 *   that leave passengers waiting with no bus (trip never left, service gap)
 *   weigh most; a silent GPS is usually a data problem, not a passenger one.
 * - `fatorLinhas`: 1 + `bonusPorLinhaExtra` per extra line affected, capped at
 *   `maxLinhasContadas` lines, because a stretch hit on several lines reaches
 *   more people.
 * - `fatorConfianca`: blend of the detector's max and mean confidence, so one
 *   strong signal counts but a cluster of weak ones does not look certain.
 */
export const PESOS_PRIORIDADE = {
  pesoTipo: {
    viagem_nao_saiu: 10,
    buraco: 9,
    desvio: 7,
    comboio: 5,
    atraso: 4,
    gps_mudo: 2,
  } satisfies Record<TipoEvento, number>,
  bonusPorLinhaExtra: 0.5,
  maxLinhasContadas: 5,
  pesoConfiancaMax: 0.7,
  pesoConfiancaMedia: 0.3,
} as const;

/** Most severe type among the events (ties keep the most frequent, then the first seen). */
export function tipoMaisGrave(eventos: Pick<EventoAgrupavel, "tipo">[]): TipoEvento {
  if (!eventos.length) throw new Error("tipoMaisGrave: lista de eventos vazia");
  const contagem = new Map<TipoEvento, number>();
  for (const e of eventos) contagem.set(e.tipo, (contagem.get(e.tipo) ?? 0) + 1);
  let melhor = eventos[0].tipo;
  for (const [tipo, n] of contagem) {
    const p = PESOS_PRIORIDADE.pesoTipo[tipo];
    const pm = PESOS_PRIORIDADE.pesoTipo[melhor];
    if (p > pm || (p === pm && n > (contagem.get(melhor) ?? 0))) melhor = tipo;
  }
  return melhor;
}

/**
 * Impact score of an incident given its events (higher = earlier in the
 * operator queue). Rounded to 3 decimals so it reads well in the UI.
 */
export function prioridade(
  incidente: { servicos: string[] },
  eventos: Pick<EventoAgrupavel, "tipo" | "confianca">[],
): number {
  if (!eventos.length) return 0;
  const P = PESOS_PRIORIDADE;
  const pesoTipo = Math.max(...eventos.map((e) => P.pesoTipo[e.tipo]));
  const linhas = Math.min(Math.max(incidente.servicos.length, 1), P.maxLinhasContadas);
  const fatorLinhas = 1 + P.bonusPorLinhaExtra * (linhas - 1);
  const confs = eventos.map((e) => e.confianca);
  const max = Math.max(...confs);
  const media = confs.reduce((a, b) => a + b, 0) / confs.length;
  const fatorConfianca = P.pesoConfiancaMax * max + P.pesoConfiancaMedia * media;
  return Math.round(pesoTipo * fatorLinhas * fatorConfianca * 1000) / 1000;
}
