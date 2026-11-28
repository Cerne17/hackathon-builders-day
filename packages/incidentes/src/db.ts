import {
  type Db,
  type FonteDados as Fonte,
  and,
  asc,
  decisoes,
  desc,
  eq,
  eventos,
  inArray,
  incidentes,
  sql,
  triagens,
} from "@repo/db";
import type { RepositorioIncidentes } from "./coordenador";
import type { Incidente } from "./tipos";

const colunasEvento = {
  idEvento: eventos.idEvento,
  detectadoEm: eventos.detectadoEm,
  tipo: eventos.tipo,
  servico: eventos.servico,
  idVeiculo: eventos.idVeiculo,
  stopId: eventos.stopId,
  confianca: eventos.confianca,
  escopoTrecho: sql<string | null>`'smtr/' || ${eventos.gtfsVersao} || '/' || ${eventos.modalSmtr} || '/' ||
    encode(convert_to(${eventos.routeIdSmtr}, 'UTF8'), 'hex')`,
};

const colunasIncidente = {
  id: incidentes.id,
  trecho: incidentes.trecho,
  janelaInicio: incidentes.janelaInicio,
  janelaFim: incidentes.janelaFim,
  tipoPrincipal: incidentes.tipoPrincipal,
  servicos: incidentes.servicos,
  prioridade: incidentes.prioridade,
  status: incidentes.status,
};

/**
 * Production storage for `coordenar` (Neon via Drizzle), restricted to one
 * data source (ADR 0010): demo events never join a live incident.
 */
export function repositorioDoBanco(db: Db, fonte: Fonte, gtfsVersao?: string | null): RepositorioIncidentes {
  const eventosDoCatalogo = fonte === "ao_vivo" && gtfsVersao ? eq(eventos.gtfsVersao, gtfsVersao) : undefined;
  return {
    eventosSemIncidente: () =>
      db
        .select(colunasEvento)
        .from(eventos)
        .where(and(eq(eventos.fonte, fonte), eventosDoCatalogo, sql`${eventos.idIncidente} is null`))
        .orderBy(asc(eventos.detectadoEm)),
    incidentesAtivos: (): Promise<Incidente[]> =>
      db
        .select(colunasIncidente)
        .from(incidentes)
        .where(and(eq(incidentes.fonte, fonte), inArray(incidentes.status, ["aberto", "triado"]),
          fonte === "ao_vivo" && gtfsVersao ? sql`starts_with(${incidentes.trecho}, ${"smtr/" + gtfsVersao + "/"})` : undefined,
        )),
    async eventosDosIncidentes(ids) {
      if (!ids.length) return [];
      const rows = await db
        .select({ ...colunasEvento, idIncidente: eventos.idIncidente })
        .from(eventos)
        .where(inArray(eventos.idIncidente, ids));
      return rows.map((r) => ({ ...r, idIncidente: r.idIncidente! }));
    },
    async criarIncidente(dados) {
      const [r] = await db.insert(incidentes).values({ ...dados, fonte }).returning({ id: incidentes.id });
      return r.id;
    },
    async atualizarIncidente(id, dados) {
      await db.update(incidentes).set(dados).where(eq(incidentes.id, id));
    },
    async vincularEventos(id, ids) {
      if (ids.length) {
        await db.update(eventos).set({ idIncidente: id }).where(inArray(eventos.idEvento, ids));
      }
    },
  };
}

export type IncidenteDaFila = typeof incidentes.$inferSelect & {
  eventos: (typeof eventos.$inferSelect)[];
  /** Latest triage of any of the incident's events, with its human decision if any. */
  triagem: (typeof triagens.$inferSelect & { decisao: typeof decisoes.$inferSelect | null }) | null;
};

/**
 * Operator queue: incidents still to handle (`aberto`, `triado`) first, then
 * the rest, each group by priority (highest first), with their events and
 * latest triage attached.
 */
export async function filaDeIncidentes(db: Db, fonte: Fonte, limite = 100): Promise<IncidenteDaFila[]> {
  const ativo = sql<number>`case when ${incidentes.status} in ('aberto', 'triado') then 0 else 1 end`;
  const incs = await db
    .select()
    .from(incidentes)
    .where(eq(incidentes.fonte, fonte))
    .orderBy(ativo, desc(incidentes.prioridade), desc(incidentes.janelaFim))
    .limit(limite);
  if (!incs.length) return [];
  const ids = incs.map((i) => i.id);

  const evs = await db
    .select()
    .from(eventos)
    .where(inArray(eventos.idIncidente, ids))
    .orderBy(asc(eventos.detectadoEm));

  const tris = await db
    .select({ triagem: triagens, decisao: decisoes, idIncidente: eventos.idIncidente })
    .from(triagens)
    .innerJoin(eventos, eq(triagens.idEvento, eventos.idEvento))
    .leftJoin(decisoes, eq(decisoes.triagemId, triagens.id))
    .where(inArray(eventos.idIncidente, ids))
    .orderBy(desc(triagens.avaliadoEm), desc(decisoes.decididoEm));

  const eventosPor = new Map<string, (typeof eventos.$inferSelect)[]>();
  for (const e of evs) {
    const k = e.idIncidente!;
    eventosPor.set(k, [...(eventosPor.get(k) ?? []), e]);
  }
  // Rows are newest first, so the first one per incident is its latest triage
  // (and, for that triage, its latest decision).
  const triagemPor = new Map<string, IncidenteDaFila["triagem"]>();
  for (const r of tris) {
    if (r.idIncidente && !triagemPor.has(r.idIncidente)) {
      triagemPor.set(r.idIncidente, { ...r.triagem, decisao: r.decisao });
    }
  }

  return incs.map((i) => ({
    ...i,
    eventos: eventosPor.get(i.id) ?? [],
    triagem: triagemPor.get(i.id) ?? null,
  }));
}
