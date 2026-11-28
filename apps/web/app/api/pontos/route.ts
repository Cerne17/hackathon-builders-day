import { createDb, pontosProximos } from "@repo/db";
import { consultaPontos } from "@repo/shared";
import { z } from "zod";
import { erroConsulta } from "@/lib/passageiro";

/**
 * GET /api/pontos?lat=&lon=&raio=
 * Bus stops within `raio` meters (default 500, max 2000), nearest first.
 */
export async function GET(req: Request) {
  const q = consultaPontos.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));
  const rows = await pontosProximos(createDb(), { lat: q.data.lat, lon: q.data.lon, raioM: q.data.raio, limite: 40 });
  return Response.json({
    pontos: rows.map((p) => ({ stopId: p.stopId, nome: p.stopName, lat: p.lat, lon: p.lon, distanciaM: Math.round(Number(p.distanciaM)) })),
  });
}
