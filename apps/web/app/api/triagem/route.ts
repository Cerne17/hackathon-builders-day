import { rastroNoBanco, triarEvento } from "@repo/agent";
import { createDb, triagens } from "@repo/db";
import { z } from "zod";
import { contextoDaConsulta, validarContexto } from "@/lib/relogio";
import { dadosDoIncidente } from "@/lib/dados-incidentes-smtr";
import { exigirOperador } from "@/lib/sessao";

// The agent loop makes several model calls; give it room.
export const maxDuration = 60;

const corpo = z.object({ idEvento: z.string().min(1) });

/**
 * POST /api/triagem { idEvento }
 * Runs the triage agent on one event, stores its recommendation in `triagens`
 * (with the run trace in `agent_runs`/`agent_steps`) and returns it for the
 * operator to accept, reject or adjust.
 */
export async function POST(req: Request) {
  const negado = await exigirOperador(req);
  if (negado) return negado;

  const parsed = corpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ erro: "Envie { idEvento: string }" }, { status: 400 });
  }

  const db = createDb();
  // Only events of the current source (ADR 0010): a demo event is "not found" live.
  const contexto = await contextoDaConsulta(db);
  const conflito = validarContexto(req, contexto);
  if (conflito) return conflito;
  const dados = await dadosDoIncidente(db, contexto, parsed.data.idEvento);
  if (!dados || !(await dados.buscarEvento(parsed.data.idEvento))) {
    return Response.json({ erro: "Evento não encontrado" }, { status: 404 });
  }

  const r = await triarEvento({ idEvento: parsed.data.idEvento, dados, rastro: rastroNoBanco(db, contexto) });

  const [salva] = await db
    .insert(triagens)
    .values({
      idEvento: parsed.data.idEvento,
      modeloTriagem: r.model,
      confiancaTriagem: r.triagem.confianca,
      recomendacao: r.triagem.recomendacao,
      textoSugerido: r.triagem.textoSugerido,
      justificativa: r.triagem.justificativa,
      runId: r.runId,
    })
    .returning();

  return Response.json({ triagem: salva, passos: r.passos });
}
