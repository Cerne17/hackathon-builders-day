import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { parse } from "csv-parse/sync";
import type { Catalogo, Forma, Viagem } from "../src/tipos";

/** Offline/administrative only. Never download or replace the GTFS in a user request. */
export function catalogoDoZip(bytes: Uint8Array): Catalogo {
  const arquivos = unzipSync(bytes);
  const ler = (nome: string): Record<string, string>[] => {
    if (!arquivos[nome]) throw new Error(`GTFS sem ${nome}`);
    return parse(Buffer.from(arquivos[nome]), { columns: true, bom: true, skip_empty_lines: true });
  };
  const rotas = new Map(ler("routes.txt").map(r => [r.route_id, r.route_short_name]));
  const viagens: Viagem[] = ler("trips.txt").map(t => ({ tripId: t.trip_id, routeId: t.route_id, shapeId: t.shape_id, directionId: t.direction_id === "" ? null : Number(t.direction_id) }));
  const pontos = new Map<string, { seq: number; ponto: [number, number, number] }[]>();
  for (const p of ler("shapes.txt")) {
    const ps = pontos.get(p.shape_id) ?? [];
    ps.push({ seq: Number(p.shape_pt_sequence), ponto: [Number(p.shape_pt_lon), Number(p.shape_pt_lat), Number(p.shape_dist_traveled)] });
    pontos.set(p.shape_id, ps);
  }
  const formas = new Map<string, Forma>();
  for (const t of viagens) {
    const ps = pontos.get(t.shapeId), linha = rotas.get(t.routeId);
    if (!ps?.length || !linha) continue;
    if (!formas.has(t.shapeId)) formas.set(t.shapeId, { ...t, linha, pontos: ps.sort((a,b) => a.seq-b.seq).map(p => p.ponto) });
  }
  return { versao: createHash("sha256").update(bytes).digest("hex"), formas: [...formas.values()], viagens };
}
