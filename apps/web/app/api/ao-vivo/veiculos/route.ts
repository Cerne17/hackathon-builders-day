import { createDb } from "@repo/db";
import type { FonteAoVivo } from "@repo/gps";
import { connection } from "next/server";
import { frotaAoVivo } from "@/lib/ao-vivo";

/**
 * GET /api/ao-vivo/veiculos?fonte=onibus|brt|todas
 * Live SMTR fleet (GTFS-Realtime), first slice of #130/#131: positions with
 * the age of each vehicle's own reading and, per source, whether the data is
 * current, old or unavailable. Separate from the replay: never mixes in demo
 * data and never falls back to it. No ETA here yet.
 */
export async function GET(req: Request) {
  await connection();
  const q = new URL(req.url).searchParams.get("fonte") ?? "todas";
  const fontes: FonteAoVivo[] = q === "onibus" ? ["onibus"] : q === "brt" ? ["brt"] : ["onibus", "brt"];
  if (!["onibus", "brt", "todas"].includes(q)) {
    return Response.json({ erro: "fonte deve ser onibus, brt ou todas" }, { status: 400 });
  }
  const frota = await frotaAoVivo(createDb(), fontes);
  return Response.json(frota, { headers: { "Cache-Control": "no-store" } });
}
