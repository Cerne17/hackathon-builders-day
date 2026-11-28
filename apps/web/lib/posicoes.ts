import { type Db, and, desc, eq, gte, inArray, lte, posicoesAoVivo, posicoesReplay, sql } from "@repo/db";
import type { ContextoOperacao } from "@repo/shared";
import { minutoDoInstante } from "@repo/gps";

export type LinhaPosicao = typeof posicoesReplay.$inferSelect & { modal?: "onibus" | "brt"; vinculo?: string; publicadoEm?: Date; routeId?: string | null; tripId?: string | null; rumo?: number | null };
export type FiltroPosicoes = { servico?: string; idVeiculo?: string; modal?: "onibus" | "brt"; routeId?: string };
export interface LeituraPosicoes {
  frota(consulta: ContextoOperacao, shapes?: string[] | "todos"): Promise<LinhaPosicao[]>;
  trilhas(consulta: ContextoOperacao, desde: number, shapes: string[] | "todos", filtro?: FiltroPosicoes): Promise<LinhaPosicao[]>;
}
/** Unified, explicitly scoped read contract. No fallback between stores. */
export function leituraPosicoes(db: Db): LeituraPosicoes {
  const ler = async (consulta: ContextoOperacao, desde: number, shapes: string[] | "todos", ultima: boolean, filtro?: FiltroPosicoes) => {
    if (shapes !== "todos" && !shapes.length) return [];
    const c = consulta;
    if (c.fonte === "demonstracao") {
      const ate = minutoDoInstante(c.instante);
      return db.select().from(posicoesReplay).where(and(
        gte(posicoesReplay.instante, new Date(ultima ? ate : desde)), lte(posicoesReplay.instante, new Date(ate)),
        lte(posicoesReplay.registradoEm, new Date(c.instante)),
        shapes === "todos" ? undefined : inArray(posicoesReplay.shapeId, shapes),
        filtro?.servico ? eq(posicoesReplay.servico, filtro.servico) : undefined,
        filtro?.idVeiculo ? eq(posicoesReplay.idVeiculo, filtro.idVeiculo) : undefined,
      ));
    }
    if (!c.gtfsVersao) return [];
    const colunas = { routeId: posicoesAoVivo.routeId, tripId: posicoesAoVivo.tripId, rumo: posicoesAoVivo.rumo, modal: posicoesAoVivo.modal, vinculo: posicoesAoVivo.vinculo, publicadoEm: posicoesAoVivo.publicadoEm, instante: posicoesAoVivo.instante, idVeiculo: posicoesAoVivo.idVeiculo,
      servico: posicoesAoVivo.servico, sentido: posicoesAoVivo.sentido, shapeId: posicoesAoVivo.shapeId,
      latitude: posicoesAoVivo.latitude, longitude: posicoesAoVivo.longitude, velocidade: posicoesAoVivo.velocidade,
      registradoEm: posicoesAoVivo.registradoEm,
      idadeS: sql<number>`greatest(0, floor(extract(epoch from (${new Date(c.instante)}::timestamptz - ${posicoesAoVivo.registradoEm}))))::int`,
    };
    const condicao = and(eq(posicoesAoVivo.versaoGtfs, c.gtfsVersao ?? ""),
      gte(posicoesAoVivo.instante, new Date(desde)), lte(posicoesAoVivo.instante, new Date(c.instante)),
      lte(posicoesAoVivo.registradoEm, new Date(c.instante)),
      shapes === "todos" ? undefined : inArray(posicoesAoVivo.shapeId, shapes),
      filtro?.servico ? eq(posicoesAoVivo.servico, filtro.servico) : undefined,
      filtro?.modal ? eq(posicoesAoVivo.modal, filtro.modal) : undefined,
      filtro?.routeId ? eq(posicoesAoVivo.routeId, filtro.routeId) : undefined,
      filtro?.idVeiculo ? eq(posicoesAoVivo.idVeiculo, filtro.idVeiculo) : undefined);
    return ultima
      ? db.selectDistinctOn([posicoesAoVivo.idVeiculo], colunas).from(posicoesAoVivo).where(condicao).orderBy(posicoesAoVivo.idVeiculo, desc(posicoesAoVivo.registradoEm))
      : db.select(colunas).from(posicoesAoVivo).where(condicao);
  };
  return {
    frota: (c, s = "todos") => ler(c, c.instante - 30 * 60_000, s, true),
    trilhas: (c, d, s, f) => ler(c, d, s, false, f),
  };
}
