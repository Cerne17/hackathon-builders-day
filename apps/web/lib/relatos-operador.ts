import { type Db, and, desc, eq, gtfsStops, lte, relatos, sql } from "@repo/db";
import type { ContextoOperacao, TipoRelato } from "@repo/shared";

/** Report kinds that put people at risk: shown first and highlighted. */
export const RISCO: TipoRelato[] = ["tiroteio", "fogo", "assedio", "acidente"];

export const ROTULO_RELATO: Record<TipoRelato, string> = {
  tiroteio: "Tiroteio ou violência",
  fogo: "Ônibus pegando fogo",
  acidente: "Acidente",
  quebrou: "Ônibus quebrou",
  desvio: "Mudou o trajeto",
  assedio: "Assédio",
  atraso: "Demorou muito",
  nao_passou: "Não passou",
  lotado: "Muito cheio",
  nao_parou: "Não parou no ponto",
  outro: "Outro",
};

export type GrupoRelatos = {
  tipo: TipoRelato;
  servico: string | null;
  stopId: string | null;
  ponto: string | null;
  quantidade: number;
  /** Simulated instant of the latest report in the group (ISO). */
  ultimo: string;
  textos: string[];
  risco: boolean;
};

/**
 * Passenger reports known at the simulated instant T, grouped by kind, line and
 * stop: several people reporting the same thing is the evidence the operator
 * weighs. Risky kinds first, then by how many reports. Reports are candidates,
 * never facts: nothing here reaches passengers without an operator decision.
 */
export async function relatosParaOperador(db: Db, { fonte, instante: T }: ContextoOperacao, limite = 200): Promise<GrupoRelatos[]> {
  const linhas = await db
    .select({
      tipo: relatos.tipo,
      servico: relatos.servico,
      stopId: relatos.stopId,
      ponto: gtfsStops.stopName,
      instante: relatos.instante,
      texto: relatos.texto,
    })
    .from(relatos)
    .leftJoin(gtfsStops, eq(relatos.stopId, gtfsStops.stopId))
    // Automated connection checks are marked TESTE-*: keep them off the operator's screen.
    .where(
      and(eq(relatos.fonte, fonte), lte(relatos.instante, new Date(T)), sql`coalesce(${relatos.servico}, '') not like 'TESTE%'`),
    )
    .orderBy(desc(relatos.instante))
    .limit(limite);

  const grupos = new Map<string, GrupoRelatos>();
  for (const l of linhas) {
    const chave = `${l.tipo}|${l.servico ?? ""}|${l.stopId ?? ""}`;
    let g = grupos.get(chave);
    if (!g) {
      g = {
        tipo: l.tipo,
        servico: l.servico,
        stopId: l.stopId,
        ponto: l.ponto,
        quantidade: 0,
        ultimo: l.instante.toISOString(),
        textos: [],
        risco: RISCO.includes(l.tipo),
      };
      grupos.set(chave, g);
    }
    g.quantidade += 1;
    if (l.texto && g.textos.length < 3) g.textos.push(l.texto);
  }
  return [...grupos.values()].sort(
    (a, b) => Number(b.risco) - Number(a.risco) || b.quantidade - a.quantidade || b.ultimo.localeCompare(a.ultimo),
  );
}
