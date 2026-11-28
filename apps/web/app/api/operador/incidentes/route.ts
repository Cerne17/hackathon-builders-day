import { createDb } from "@repo/db";
import { filaNoInstante } from "@repo/incidentes";
import { filaDeIncidentes } from "@repo/incidentes/db";
import { connection } from "next/server";
import { contextoHttp } from "@/lib/relogio";
import { exigirOperador } from "@/lib/sessao";

/**
 * GET /api/operador/incidentes?t=<ISO>
 * Operator queue at `t` (default: simulated clock): only incidents and events
 * detected up to then (availability rule, #56). Incidents to handle
 * (`aberto`, `triado`) first, by priority, each with its events and latest
 * triage (plus decision).
 */
export async function GET(req: Request) {
  // Always dynamic: the queue changes with every coordinator run.
  await connection();
  const negado = await exigirOperador(req);
  if (negado) return negado;

  const db = createDb();
  const t = new URL(req.url).searchParams.get("t") ?? undefined;
  if (t && !Number.isFinite(Date.parse(t))) return Response.json({ erro: "t deve ser ISO 8601" }, { status: 400 });
  const contexto = await contextoHttp(db, t);
  if (contexto instanceof Response) return contexto;
  const T = contexto.instante;
  const incidentes = filaNoInstante(await filaDeIncidentes(db, 500, contexto.fonte), T);
  return Response.json({ instante: new Date(T).toISOString(), incidentes });
}
