import { createHash } from "node:crypto";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { lerCatalogoGtfs } from "./catalogo-gtfs";

const routes = strToU8("route_id,route_short_name\nR,123\n");
const trips = strToU8("trip_id,route_id,shape_id,direction_id\nT,R,S,0\n");
const shapes = strToU8("shape_id,shape_pt_sequence,shape_pt_lon,shape_pt_lat\nS,1,-43.2,-22.9\nS,2,-43.3,-22.9\n");
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

describe("lerCatalogoGtfs", () => {
  it("exige o hash aprovado e guarda a versão completa no catálogo", () => {
    const bytes = zipSync({ "routes.txt": routes, "trips.txt": trips, "shapes.txt": shapes });
    expect(() => lerCatalogoGtfs(bytes)).toThrow(/GTFS_SHA256/);
    expect(() => lerCatalogoGtfs(bytes, "0".repeat(64))).toThrow(/não confere/);
    expect(lerCatalogoGtfs(bytes, sha(bytes))).toMatchObject({ versao: sha(bytes), viagens: [{ tripId: "T" }] });
  });

  it("recusa catálogo incompleto ou com viagens sem referência válida", () => {
    const incompleto = zipSync({ "trips.txt": trips, "shapes.txt": shapes });
    expect(() => lerCatalogoGtfs(incompleto, sha(incompleto))).toThrow(/sem routes.txt/);
    const outro = zipSync({
      "routes.txt": strToU8("route_id,route_short_name\nOUTRA,123\n"), "trips.txt": trips, "shapes.txt": shapes,
    });
    expect(() => lerCatalogoGtfs(outro, sha(outro))).toThrow(/sem viagem compatível/);
  });
});
