import { readFileSync } from "node:fs";
import { asc, eq, gtfsRoutes, gtfsShapes, inArray, type Db } from "@repo/db";
import { parse } from "csv-parse/sync";
import { unzipSync } from "fflate";
import type { TracadoGps } from "../src/tracado";

const ZIP = new URL("../../../data/builders-day-rio/mobilidade/referencias/gtfs_schedule.zip", import.meta.url);
const LOTE = 32;

async function lerDoBanco(db: Db) {
  const ids = await db.select({ shapeId: gtfsShapes.shapeId }).from(gtfsShapes).orderBy(asc(gtfsShapes.shapeId));
  const tracados = new Map<string, TracadoGps>();
  for (let i = 0; i < ids.length; i += LOTE) {
    const rows = await db
      .select({ shapeId: gtfsShapes.shapeId, pontos: gtfsShapes.pontos, linha: gtfsRoutes.shortName })
      .from(gtfsShapes)
      .innerJoin(gtfsRoutes, eq(gtfsRoutes.routeId, gtfsShapes.routeId))
      .where(inArray(gtfsShapes.shapeId, ids.slice(i, i + LOTE).map((r) => r.shapeId)));
    for (const { shapeId, linha, pontos } of rows) tracados.set(shapeId, { linha, pontos });
  }
  return tracados;
}

function lerDoZip() {
  const nomes = new Set(["routes.txt", "trips.txt", "shapes.txt"]);
  const arquivos = unzipSync(readFileSync(process.env.GTFS_ARQUIVO ?? ZIP), { filter: ({ name }) => nomes.has(name) });
  const ler = (nome: string): Record<string, string>[] =>
    parse(Buffer.from(arquivos[nome]), { columns: true, bom: true, skip_empty_lines: true, relax_column_count: true });

  const linhas = new Map(ler("routes.txt").map((r) => [r.route_id, r.route_short_name]));
  const tracados = new Map<string, TracadoGps>();
  for (const t of ler("trips.txt")) {
    const linha = linhas.get(t.route_id);
    if (t.shape_id && linha && !tracados.has(t.shape_id)) tracados.set(t.shape_id, { linha, pontos: [] });
  }
  for (const p of ler("shapes.txt").sort((a, b) => Number(a.shape_pt_sequence) - Number(b.shape_pt_sequence))) {
    tracados.get(p.shape_id)?.pontos.push([Number(p.shape_pt_lon), Number(p.shape_pt_lat), Number(p.shape_dist_traveled ?? 0)]);
  }
  for (const [id, shape] of tracados) if (shape.pontos.length < 2) tracados.delete(id);
  return tracados;
}

/** Use the same catalogue as the deployed API when the replay is stored in Neon. */
export async function carregarTracados(db: Db | null) {
  const tracados = db ? await lerDoBanco(db) : lerDoZip();
  if (!tracados.size) throw new Error("GTFS sem traçados. Carregue os dados com pnpm gtfs:load.");
  return tracados;
}
