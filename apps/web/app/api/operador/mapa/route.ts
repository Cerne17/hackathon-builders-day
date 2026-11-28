import { createDb } from "@repo/db";
import { consultaChegadas } from "@repo/shared";
import { z } from "zod";
import { camadasDoMapa } from "@/lib/mapa-operador";
import { erroConsulta } from "@/lib/passageiro";
import { contextoHttp } from "@/lib/relogio";
import { exigirOperador } from "@/lib/sessao";

// Projects the whole fleet on its shapes; the first call also loads the network.
export const maxDuration = 30;

/**
 * GET /api/operador/mapa?t=<ISO>
 * Operator map layers at `t` (default: simulated clock): fleet, buses'
 * slowdown per segment (observed ÷ typical ≥ 1.3), lack of service per stop
 * (estimated wait ≥ 2 headways) and active incidents with their location.
 */
export async function GET(req: Request) {
  const negado = await exigirOperador(req);
  if (negado) return negado;
  const q = consultaChegadas.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));
  const db = createDb();
  const contexto = await contextoHttp(db, q.data.t);
  if (contexto instanceof Response) return contexto;
  return Response.json(await camadasDoMapa(db, contexto));
}
