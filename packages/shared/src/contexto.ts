/**
 * Operation context (ADR 0010): which data source a request reads and at which
 * instant. Resolved once at the request boundary and passed to the domain, so
 * operator, passenger and agents always agree on both.
 */
export const FONTES = ["demonstracao", "ao_vivo"] as const;

/** `demonstracao`: replay of a past day under the shared clock. `ao_vivo`: the SMTR feeds, now. */
export type Fonte = (typeof FONTES)[number];

export type ContextoOperacao = {
  fonte: Fonte;
  revisao: number;
  /** Query instant (epoch ms): the shared clock in the demo, current UTC live. */
  instante: number;
  /** Hash of the GTFS the source is read against, or null while it is not recorded (#130). */
  gtfsVersao: string | null;
};

export const ehFonte = (x: unknown): x is Fonte => (FONTES as readonly unknown[]).includes(x);

export const chaveContexto = (c: Pick<ContextoOperacao, "fonte" | "gtfsVersao" | "revisao">) =>
  `${c.fonte}:${c.gtfsVersao ?? "replay"}:${c.revisao}`;
