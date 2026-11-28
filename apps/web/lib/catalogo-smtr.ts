import { type Db, asc, eq, gt, gtfsRoutes, gtfsShapes, smtrCatalogos } from "@repo/db";
import { type Catalogo, type Forma, hashFormas } from "@repo/smtr";

export async function formasDoBanco(db: Db): Promise<Forma[]> {
  const formas: Forma[] = []; let depois = "";
  for (;;) {
    const lote = await db.select({ shapeId: gtfsShapes.shapeId, routeId: gtfsShapes.routeId,
      directionId: gtfsShapes.directionId, linha: gtfsRoutes.shortName, pontos: gtfsShapes.pontos })
      .from(gtfsShapes).innerJoin(gtfsRoutes, eq(gtfsShapes.routeId, gtfsRoutes.routeId))
      .where(gt(gtfsShapes.shapeId, depois)).orderBy(asc(gtfsShapes.shapeId)).limit(100);
    formas.push(...lote);
    if (lote.length < 100) return formas;
    depois = lote.at(-1)!.shapeId;
  }
}
let cache: { versao: string; expira: number; dados: Promise<Catalogo> } | undefined;
export async function catalogoSmtr(db: Db, versao: string): Promise<Catalogo> {
  if (!versao || versao === "evento") throw new Error("Configure SMTR_GTFS_VERSION e importe o catálogo antes de usar dados ao vivo");
  if (cache?.versao === versao && cache.expira > Date.now()) return cache.dados;
  const dados = (async () => {
    const [meta] = await db.select().from(smtrCatalogos).where(eq(smtrCatalogos.versao, versao)).limit(1);
    if (!meta) throw new Error("Catálogo SMTR não importado");
    const formas = await formasDoBanco(db);
    if (hashFormas(formas) !== meta.formasHash) throw new Error("O GTFS do banco divergiu do catálogo validado");
    return { versao, formas, viagens: meta.viagens };
  })();
  cache = { versao, expira: Date.now() + 5 * 60_000, dados };
  dados.catch(() => { if (cache?.dados === dados) cache = undefined; });
  return dados;
}
