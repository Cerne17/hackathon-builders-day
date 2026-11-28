import { type TrajetoDados, planejarTrajeto, rastroNoBanco } from "@repo/agent";
import { createDb } from "@repo/db";
import { lugar } from "@repo/shared";
import { z } from "zod";
import { buscarPontosPorNome, chegadasDoPonto, planejarRotas } from "@/lib/consultas-passageiro";
import { erroConsulta } from "@/lib/passageiro";
import { instanteDaConsulta } from "@/lib/relogio";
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
  const T = await instanteDaConsulta(db, q.data.t);
  const dados: TrajetoDados = {
    instante: () => T,
    buscarLugar: (texto) => buscarPontosPorNome(db, texto),
    async planejarRotas({ de, para, k }) {
      const a = lugar.safeParse(de);
      const b = lugar.safeParse(para);
      if (!a.success || !b.success) return null;
      return planejarRotas(db, { de: a.data, para: b.data, T, k });
    },
    async proximosOnibus(stopId) {
      const r = await chegadasDoPonto(db, stopId, T);
      return r && { ponto: r.ponto, chegadas: r.chegadas };
    },
  };

  const r = await planejarTrajeto({
    pergunta: q.data.pergunta,
    origem: q.data.origem,
    chegarAte: q.data.chegarAte,
    destino: q.data.destino,
    dados,
    rastro: rastroNoBanco(db),
  });

  return Response.json({
    instante: new Date(T).toISOString(),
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
