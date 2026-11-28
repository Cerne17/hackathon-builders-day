import { createHash } from "node:crypto";
import type { Forma } from "./tipos";
/** Hash exactly what the runtime projects on; independent of trip iteration order. */
export function hashFormas(formas: Pick<Forma, "shapeId" | "routeId" | "directionId" | "pontos" | "linha">[]) {
  return createHash("sha256").update(JSON.stringify([...formas].sort((a,b) => a.shapeId.localeCompare(b.shapeId)).map(f => ({
    shapeId: f.shapeId, linha: f.linha, routeId: f.routeId, directionId: f.directionId, pontos: f.pontos,
  })))).digest("hex");
}
