export type FonteDados = "demonstracao" | "ao_vivo";
export type ContextoOperacao = { fonte: FonteDados; instante: number; versaoGtfs: string; revisao: number };
/** Numeric legacy/offline queries are always demonstration queries. */
export type ConsultaOperacao = ContextoOperacao | number;
export const comoContexto = (c: ConsultaOperacao): ContextoOperacao => typeof c === "number"
  ? { fonte: "demonstracao", instante: c, versaoGtfs: "evento", revisao: 0 } : c;
export const chaveContexto = (c: Pick<ContextoOperacao, "fonte" | "versaoGtfs" | "revisao">) => `${c.fonte}:${c.versaoGtfs}:${c.revisao}`;
export function contextoCompativel(chave: string | null, c: ContextoOperacao) { return chave === chaveContexto(c); }
