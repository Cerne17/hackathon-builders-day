import { createDb } from "@repo/db";
import { comandar } from "@repo/gps";
import { connection } from "next/server";
import { z } from "zod";
import { gravarRelogio, janelaDoReplay, lerRelogio, relogioParaJson } from "@/lib/relogio";
import { exigirOperador } from "@/lib/sessao";

/**
 * GET /api/replay/relogio
 * The shared simulated clock: current simulated instant, speed and whether it
 * is paused. Every screen shows this instant (ADR 0004).
 */
export async function GET() {
  await connection();
  const db = createDb();
  const janela = await janelaDoReplay(db);
  return Response.json(relogioParaJson(await lerRelogio(db, janela), janela));
}

const instante = z.iso.datetime().transform((s) => Date.parse(s));
const velocidade = z.number().positive().max(120);
const comando = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("iniciar"), instante: instante.optional(), velocidade: velocidade.optional() }),
  z.object({ acao: z.literal("pausar") }),
  z.object({ acao: z.literal("retomar") }),
  z.object({ acao: z.literal("ajustar"), instante: instante.optional(), velocidade: velocidade.optional() }),
]);

/**
 * POST /api/replay/relogio { acao: "iniciar" | "pausar" | "retomar" | "ajustar", instante?, velocidade? }
 * Controls the shared clock. Operator only.
 */
export async function POST(req: Request) {
  const negado = await exigirOperador(req);
  if (negado) return negado;

  const parsed = comando.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ erro: "Comando inválido", detalhes: z.treeifyError(parsed.error) }, { status: 400 });
  }
  const db = createDb();
  const agora = Date.now();
  const janela = await janelaDoReplay(db);
  const novo = comandar(await lerRelogio(db, janela), parsed.data, janela, agora);
  await gravarRelogio(db, novo);
  return Response.json(relogioParaJson(novo, janela, agora));
}
