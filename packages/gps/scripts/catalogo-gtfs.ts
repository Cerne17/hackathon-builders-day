import { createHash } from "node:crypto";
import { parse } from "csv-parse/sync";
import { unzipSync } from "fflate";
import { catalogoDeLinhasGtfs } from "../src/realtime/vinculo";

export const SHA256_GTFS_EVENTO = "a99f925460e7628b6eeecb9952430542c06b3e2800afa8ba7f9765fd2e6f26f1";
const colunas = {
  "routes.txt": ["route_id", "route_short_name"],
  "trips.txt": ["trip_id", "route_id", "shape_id"],
  "shapes.txt": ["shape_id", "shape_pt_sequence", "shape_pt_lon", "shape_pt_lat"],
};

/** Open a reviewed snapshot only. Call before collecting, outside request handlers. */
export function lerCatalogoGtfs(bytes: Uint8Array, shaEsperado?: string) {
  if (!shaEsperado || !/^[\da-f]{64}$/i.test(shaEsperado)) {
    throw new Error("Defina GTFS_SHA256 com o SHA-256 completo do catálogo revisado.");
  }
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== shaEsperado.toLowerCase()) throw new Error(`SHA-256 do catálogo GTFS não confere (${sha}).`);

  const arquivos = unzipSync(bytes, { filter: ({ name }) => Object.hasOwn(colunas, name) });
  function ler(nome: keyof typeof colunas): Record<string, string>[] {
    const arquivo = arquivos[nome];
    if (!arquivo) throw new Error(`Catálogo GTFS sem ${nome}.`);
    const linhas: Record<string, string>[] = parse(Buffer.from(arquivo), {
      columns: true, bom: true, skip_empty_lines: true, relax_column_count: true,
    });
    if (!linhas.length || !colunas[nome].every((coluna) => Object.hasOwn(linhas[0], coluna))) {
      throw new Error(`Catálogo GTFS sem linhas ou colunas esperadas em ${nome}.`);
    }
    return linhas;
  }
  const catalogo = catalogoDeLinhasGtfs(sha, { trips: ler("trips.txt"), routes: ler("routes.txt"), shapes: ler("shapes.txt") });
  if (![...catalogo.viagens].some((v) => v.shapeId && catalogo.tracados.has(v.shapeId) && catalogo.linhas.has(v.routeId))) {
    throw new Error("Catálogo GTFS sem viagem compatível com as linhas e os traçados.");
  }
  return catalogo;
}
