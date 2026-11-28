import { createDb } from "@repo/db";
import { lugar } from "@repo/shared";
import { z } from "zod";
import { contextoHttp, validarContexto } from "@/lib/relogio";
import { consultarTrajeto } from "@/lib/assistente-trajeto";
import { erroConsulta } from "@/lib/passageiro";
import { lerSessao } from "@/lib/sessao";

// Several model calls plus routing; give the loop room.
export const maxDuration = 60;

const corpo = z.object({
  pergunta: z.string().min(3).max(300),
  /** "lat,lon" (browser location) or a stop_id. */
  origem: z.string().min(1),
  /** Optional deadline from the UI, HH:MM Rio time. */
  chegarAte: z
    .string()
    .regex(/^\d{1,2}:\d{2}$/)
    .optional(),
  /** Destination stop the passenger picked from `opcoes` of a previous answer. */
  destino: z.string().regex(/^[\w.-]+$/).optional(),
  t: z.iso.datetime().optional(),
});

/**
 * POST /api/agente/trajeto { pergunta, origem, chegarAte?, t? }
 * Passenger trip agent (#23): finds the destination, plans with transfers,
 * checks the deadline and answers in Portuguese. The route returned is the one
 * the routing tool produced, and `conferencia` lists any mismatch with the
 * model's text. For passengers and anonymous visitors; operators have their own agents.
 */
export async function POST(req: Request) {
  const sessao = await lerSessao(req.headers);
  if (sessao?.user.papel === "operador") {
    return Response.json(
      { erro: "O assistente de trajeto é para passageiros. Use os agentes do painel do operador." },
      { status: 403 },
    );
  }

  const q = corpo.safeParse(await req.json().catch(() => null));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));
  if (!lugar.safeParse(q.data.origem).success) return erroConsulta(null, "origem deve ser 'lat,lon' ou um stop_id");

  const db = createDb();
  const contexto = await contextoHttp(db, q.data.t);
  if (contexto instanceof Response) return contexto;
  const conflito = validarContexto(req, contexto);
  if (conflito) return conflito;
  const { instante, resultado: r } = await consultarTrajeto(q.data, contexto);

  return Response.json({
    instante,
    runId: r.runId,
    modelo: r.model,
    ...r.resposta,
    rota: r.rota,
    alertas: r.alertas,
    conferencia: r.conferencia,
    opcoes: r.opcoes,
    passos: r.passos,
  });
}
