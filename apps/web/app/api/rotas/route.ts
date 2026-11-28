import { createDb } from "@repo/db";
import { consultaRotas } from "@repo/shared";
import { z } from "zod";
import { planejarRotas } from "@/lib/consultas-passageiro";
import { erroConsulta, instanteDaConsulta } from "@/lib/passageiro";

/**
 * GET /api/rotas?de=<lat,lon|stop_id>&para=<lat,lon|stop_id>&t=<ISO>&k=<1..5>
 * Fastest route and fewest-transfers route (ADR 0007), with alerts on the
 * lines and stops they use. First boarding waits come from the real ETA.
 */
export async function GET(req: Request) {
  const q = consultaRotas.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));

  const db = createDb();
  const T = await instanteDaConsulta(db, q.data.t);
  const r = await planejarRotas(db, { de: q.data.de, para: q.data.para, T, k: q.data.k });
  if (!r) return Response.json({ erro: "Ponto de origem ou destino não encontrado" }, { status: 404 });

  return Response.json({ instante: new Date(T).toISOString(), ...r });
}
