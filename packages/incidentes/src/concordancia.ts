import type { decisoes, triagens } from "@repo/db/schema";

type Par = {
  recomendacao: (typeof triagens.$inferSelect)["recomendacao"];
  decisao: (typeof decisoes.$inferSelect)["decisaoHumana"];
};

export type Concordancia = {
  total: number;
  aceitou: number;
  ajustou: number;
  rejeitou: number;
  /** Share of decisions that kept the AI's recommendation (accepted or adjusted text), 0–1. Null without decisions. */
  taxa: number | null;
};

/**
 * AI × human agreement over each triage's latest decision. "Ajustou" keeps the
 * recommendation and only edits the text, so it counts as agreement;
 * "rejeitou" is the only disagreement.
 */
export function concordancia(pares: Par[]): Concordancia {
  const c = { total: pares.length, aceitou: 0, ajustou: 0, rejeitou: 0 };
  for (const p of pares) c[p.decisao] += 1;
  return { ...c, taxa: c.total ? (c.aceitou + c.ajustou) / c.total : null };
}

/**
 * Whether a decision publishes an alert to passengers: the operator accepted
 * an "avisar" recommendation, or adjusted the text (publishing it either way).
 */
export function publicaAviso(p: Par) {
  return p.decisao === "ajustou" || (p.decisao === "aceitou" && p.recomendacao === "avisar");
}
