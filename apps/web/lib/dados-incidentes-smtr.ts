import { dadosDoBanco, dadosMonitorDoBanco } from "@repo/agent";
import { type Db, and, eq, eventos, lte } from "@repo/db";
import type { ContextoOperacao } from "@repo/shared";
import { catalogoSmtr } from "./catalogo-smtr";

export async function dadosDoIncidente(db: Db, contexto: ContextoOperacao, id: string) {
  const { fonte, gtfsVersao, instante } = contexto;
  if (fonte === "demonstracao") return { ...dadosDoBanco(db, fonte), ...dadosMonitorDoBanco(db, fonte) };
  if (!gtfsVersao) return null;

  const [e] = await db.select({
    modal: eventos.modalSmtr, routeId: eventos.routeIdSmtr,
  }).from(eventos).where(and(
    eq(eventos.idEvento, id), eq(eventos.fonte, fonte), eq(eventos.gtfsVersao, gtfsVersao),
    lte(eventos.detectadoEm, new Date(instante)),
  )).limit(1);
  if (!e?.modal || !e.routeId || !(await catalogoSmtr(db, gtfsVersao).catch(() => null))) return null;
  const smtr = { versao: gtfsVersao, modal: e.modal, routeId: e.routeId };
  return { ...dadosDoBanco(db, fonte, smtr), ...dadosMonitorDoBanco(db, fonte, smtr) };
}
