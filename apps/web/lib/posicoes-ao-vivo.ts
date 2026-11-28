import { type Db, and, desc, eq, gte, lte, posicoesAoVivo, sql } from "@repo/db";

/** Positions known at T, only from the approved catalog; never reads replay. */
export function posicoesAoVivoNoInstante(db: Db, versaoGtfs: string, T: number) {
  return db.selectDistinctOn([posicoesAoVivo.idVeiculo], {
    idVeiculo: posicoesAoVivo.idVeiculo, servico: posicoesAoVivo.servico, sentido: posicoesAoVivo.sentido,
    shapeId: posicoesAoVivo.shapeId, latitude: posicoesAoVivo.latitude, longitude: posicoesAoVivo.longitude,
    velocidade: posicoesAoVivo.velocidade, registradoEm: posicoesAoVivo.registradoEm, instante: posicoesAoVivo.instante,
    routeId: posicoesAoVivo.routeId, tripId: posicoesAoVivo.tripId, rumo: posicoesAoVivo.rumo,
    modal: posicoesAoVivo.modal, vinculo: posicoesAoVivo.vinculo, publicadoEm: posicoesAoVivo.publicadoEm,
    idadeS: sql<number>`greatest(0, floor(extract(epoch from (${new Date(T)}::timestamptz - ${posicoesAoVivo.registradoEm}))))::int`,
  }).from(posicoesAoVivo).where(and(eq(posicoesAoVivo.versaoGtfs, versaoGtfs),
    gte(posicoesAoVivo.instante, new Date(T - 30 * 60_000)), lte(posicoesAoVivo.instante, new Date(T)),
    lte(posicoesAoVivo.registradoEm, new Date(T))))
    .orderBy(posicoesAoVivo.idVeiculo, desc(posicoesAoVivo.registradoEm));
}
