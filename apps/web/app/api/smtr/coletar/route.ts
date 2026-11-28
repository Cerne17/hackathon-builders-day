import { timingSafeEqual } from "node:crypto";
import { createDb } from "@repo/db";
import { coletarSmtr } from "@/lib/coleta-smtr";
export const maxDuration = 60;
/** Optional external scheduler. Cadence/plan must be provisioned explicitly. */
export async function POST(req: Request) {
  const segredo = req.method === "GET" ? process.env.CRON_SECRET : process.env.SMTR_COLLECTOR_SECRET ?? process.env.CRON_SECRET;
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!segredo || Buffer.byteLength(token) !== Buffer.byteLength(segredo) || !timingSafeEqual(Buffer.from(token), Buffer.from(segredo))) {
    return Response.json({ erro: "Coletor não autorizado" }, { status: 401 });
  }
  const db = createDb(), resultados = [];
  for (const modal of ["onibus", "brt"] as const) {
    resultados.push(await coletarSmtr(db, modal));
    if (modal === "onibus") await new Promise(r => setTimeout(r, 1100));
  }
  return Response.json({ resultados });
}

export const GET = POST;
