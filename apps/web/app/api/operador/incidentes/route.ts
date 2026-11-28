import { createDb } from "@repo/db";
import { filaDeIncidentes } from "@repo/incidentes/db";
import { connection } from "next/server";
import { exigirOperador } from "@/lib/sessao";

/**
 * GET /api/operador/incidentes
 * Operator queue: incidents to handle (`aberto`, `triado`) first, by priority
 * (highest first), each with its events and latest triage (plus decision).
 */
export async function GET(req: Request) {
  // Always dynamic: the queue changes with every coordinator run.
  await connection();
  const negado = await exigirOperador(req);
  if (negado) return negado;

  const incidentes = await filaDeIncidentes(createDb());
  return Response.json({ incidentes });
}
