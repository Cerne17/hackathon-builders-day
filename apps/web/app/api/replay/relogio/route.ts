import { createDb } from "@repo/db";
import { comandar } from "@repo/gps";
import { connection } from "next/server";
import { z } from "zod";
import { FONTES } from "@repo/shared";
import { gravarRelogio, janelaDoReplay, lerRelogio, relogioParaJson, trocarFonte, validarContexto } from "@/lib/relogio";
import { catalogoSmtr } from "@/lib/catalogo-smtr";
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
  const contexto = { fonte: atual.fonte, instante: agora, revisao: atual.revisao ?? 1,
    gtfsVersao: atual.fonte === "ao_vivo" ? process.env.SMTR_GTFS_VERSION ?? null : null };
  const conflito = validarContexto(req, contexto);
  if (conflito) return conflito;
  if (cmd.acao === "fonte" && cmd.fonte === "ao_vivo") {
    try { await catalogoSmtr(db, process.env.SMTR_GTFS_VERSION ?? ""); }
    catch { return Response.json({ erro: "Importe e configure o catálogo GTFS antes de ativar a fonte ao vivo." }, { status: 503 }); }
  }
  if (cmd.acao !== "fonte" && atual.fonte === "ao_vivo") {
    return Response.json({ erro: "O relógio só pode ser controlado na demonstração" }, { status: 409 });
  }
  const novo = cmd.acao === "fonte" ? trocarFonte(atual, cmd.fonte, janela, agora) : { ...comandar(atual, cmd, janela, agora), fonte: atual.fonte };
  if (!(await gravarRelogio(db, novo, atual))) return Response.json({ erro: "A fonte mudou durante o comando. Atualize a tela." }, { status: 409 });
  return Response.json(relogioParaJson(novo, janela, agora));
}
