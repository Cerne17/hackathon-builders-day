/**
 * The signed-in passenger's own data (#22, ADR 0008): favorite stops and
 * lines, and the routes they looked up. Every query is scoped by `usuarioId`,
 * which always comes from the server session, never from the request body.
 */
import { and, type Db, desc, eq, favoritos, gtfsRoutes, gtfsShapes, gtfsStops, inArray, sql, trajetosHistorico } from "@repo/db";
import { type FavoritoApi, LIMITE_FAVORITOS, LIMITE_HISTORICO, type TipoFavorito, type TrajetoApi } from "@repo/shared";

export async function listarFavoritos(db: Db, usuarioId: string): Promise<FavoritoApi[]> {
  const rows = await db
    .select()
    .from(favoritos)
    .where(eq(favoritos.usuarioId, usuarioId))
    .orderBy(desc(favoritos.criadoEm));
  return rows.map((f) => ({ id: f.id, tipo: f.tipo, ref: f.ref, rotulo: f.rotulo, criadoEm: f.criadoEm.toISOString() }));
}

/** Adds (or relabels) a favorite. `false` when the account already has the maximum. */
/**
 * Whether a favorite points at something real (#105): a stop must be a GTFS
 * stop; a line, a shape id (current favorites) or a line number (older ones).
 */
export async function refExiste(db: Db, tipo: TipoFavorito, ref: string) {
  if (tipo === "ponto") {
    const r = await db.select({ id: gtfsStops.stopId }).from(gtfsStops).where(eq(gtfsStops.stopId, ref)).limit(1);
    return r.length > 0;
  }
  const [porShape, porNumero] = await Promise.all([
    db.select({ id: gtfsShapes.shapeId }).from(gtfsShapes).where(eq(gtfsShapes.shapeId, ref)).limit(1),
    db.select({ id: gtfsRoutes.routeId }).from(gtfsRoutes).where(eq(gtfsRoutes.shortName, ref)).limit(1),
  ]);
  return porShape.length > 0 || porNumero.length > 0;
}

export async function favoritar(db: Db, usuarioId: string, f: { tipo: TipoFavorito; ref: string; rotulo: string }) {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(favoritos)
    .where(eq(favoritos.usuarioId, usuarioId));
  const jaExiste = await db
    .select({ id: favoritos.id })
    .from(favoritos)
    .where(and(eq(favoritos.usuarioId, usuarioId), eq(favoritos.tipo, f.tipo), eq(favoritos.ref, f.ref)))
    .limit(1);
  if (!jaExiste.length && n >= LIMITE_FAVORITOS) return false;
  await db
    .insert(favoritos)
    .values({ usuarioId, ...f })
    .onConflictDoUpdate({ target: [favoritos.usuarioId, favoritos.tipo, favoritos.ref], set: { rotulo: f.rotulo } });
  return true;
}

export async function desfavoritar(db: Db, usuarioId: string, f: { tipo: TipoFavorito; ref: string }) {
  await db
    .delete(favoritos)
    .where(and(eq(favoritos.usuarioId, usuarioId), eq(favoritos.tipo, f.tipo), eq(favoritos.ref, f.ref)));
}

export async function listarHistorico(db: Db, usuarioId: string): Promise<TrajetoApi[]> {
  const rows = await db
    .select()
    .from(trajetosHistorico)
    .where(eq(trajetosHistorico.usuarioId, usuarioId))
    .orderBy(desc(trajetosHistorico.consultadoEm))
    .limit(LIMITE_HISTORICO);
  // "lat,lon" has a comma; anything else is a stop_id whose name the GTFS knows.
  const stopIds = [...new Set(rows.flatMap((t) => [t.de, t.para]).filter((v) => !v.includes(",")))];
  const nomes = new Map(
    stopIds.length
      ? (
          await db.select({ id: gtfsStops.stopId, nome: gtfsStops.stopName }).from(gtfsStops).where(inArray(gtfsStops.stopId, stopIds))
        ).map((s) => [s.id, s.nome])
      : [],
  );
  const rotulo = (v: string) => (v.includes(",") ? "Local no mapa" : (nomes.get(v) ?? v));
  return rows.map((t) => ({
    id: t.id,
    de: t.de,
    para: t.para,
    deRotulo: rotulo(t.de),
    paraRotulo: rotulo(t.para),
    consultadoEm: t.consultadoEm.toISOString(),
  }));
}

/**
 * Records a route lookup. Repeating the latest lookup only refreshes its time,
 * and the account keeps its newest `LIMITE_HISTORICO` entries.
 */
export async function registrarTrajeto(db: Db, usuarioId: string, de: string, para: string) {
  const recentes = await db
    .select({ id: trajetosHistorico.id, de: trajetosHistorico.de, para: trajetosHistorico.para })
    .from(trajetosHistorico)
    .where(eq(trajetosHistorico.usuarioId, usuarioId))
    .orderBy(desc(trajetosHistorico.consultadoEm))
    .limit(LIMITE_HISTORICO + 1);

  const ultimo = recentes[0];
  if (ultimo && ultimo.de === de && ultimo.para === para) {
    await db.update(trajetosHistorico).set({ consultadoEm: new Date() }).where(eq(trajetosHistorico.id, ultimo.id));
    return;
  }
  await db.insert(trajetosHistorico).values({ usuarioId, de, para });
  // The new row pushes the oldest ones past the limit.
  const excedentes = recentes.slice(LIMITE_HISTORICO - 1).map((t) => t.id);
  if (excedentes.length) await db.delete(trajetosHistorico).where(inArray(trajetosHistorico.id, excedentes));
}
