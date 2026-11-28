import { createDb } from "@repo/db";
import { comandar } from "@repo/gps";
import { connection } from "next/server";
import { z } from "zod";
import { FONTES } from "@repo/shared";
import { gravarRelogio, janelaDoReplay, lerRelogio, relogioParaJson, trocarFonte } from "@/lib/relogio";
import { exigirOperador } from "@/lib/sessao";

/**
 * GET /api/replay/relogio
 * The shared operation context: data source (`demonstracao` | `ao_vivo`) and,
 * in the demo, the simulated instant, speed and whether it is paused. Every
 * screen shows this instant (ADR 0004, ADR 0010).
 */
export async function GET() {
  await connection();
  const db = createDb();
  const janela = await janelaDoReplay(db);
  return Response.json(relogioParaJson(await lerRelogio(db, () => janela), janela));
}

const instante = z.iso.datetime().transform((s) => Date.parse(s));
const velocidade = z.number().positive().max(120);
const comando = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("iniciar"), instante: instante.optional(), velocidade: velocidade.optional() }),
  z.object({ acao: z.literal("pausar") }),
  z.object({ acao: z.literal("retomar") }),
  z.object({ acao: z.literal("ajustar"), instante: instante.optional(), velocidade: velocidade.optional() }),
  z.object({ acao: z.literal("fonte"), fonte: z.enum(FONTES) }),
]);

/**
 * POST /api/replay/relogio { acao: "iniciar" | "pausar" | "retomar" | "ajustar", instante?, velocidade? }
 *                          | { acao: "fonte", fonte: "demonstracao" | "ao_vivo" }
 * Controls the shared clock or switches the data source. Operator only. Clock
 * commands are refused while live: live time is not simulated.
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
  const atual = await lerRelogio(db, () => janela);
  const cmd = parsed.data;
  if (cmd.acao !== "fonte" && atual.fonte === "ao_vivo") {
    return Response.json({ erro: "O relógio só pode ser controlado na demonstração" }, { status: 409 });
  }
  const novo = cmd.acao === "fonte" ? trocarFonte(atual, cmd.fonte, janela, agora) : { ...comandar(atual, cmd, janela, agora), fonte: atual.fonte };
  await gravarRelogio(db, novo);
  return Response.json(relogioParaJson(novo, janela, agora));
}
