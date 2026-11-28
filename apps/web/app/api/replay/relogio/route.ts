import { and, eq, relogioSimulado, sql, createDb } from "@repo/db";
import { comandar } from "@repo/gps";
import { connection } from "next/server";
import { z } from "zod";
import { gravarRelogio, janelaDoReplay, lerRelogio, relogioParaJson, validarContexto } from "@/lib/relogio";
import { catalogoSmtr } from "@/lib/catalogo-smtr";
import { exigirOperador } from "@/lib/sessao";

/**
 * GET /api/replay/relogio
 * The shared simulated clock: current simulated instant, speed and whether it
 * is paused. Every screen shows this instant (ADR 0004).
 */
export async function GET() {
  await connection();
  const db = createDb(), janela = await janelaDoReplay(db);
  return Response.json(relogioParaJson(await lerRelogio(db, janela), janela));
}

const instante = z.iso.datetime().transform((s) => Date.parse(s));
const velocidade = z.number().positive().max(120);
const comando = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("fonte"), fonte: z.enum(["demonstracao", "ao_vivo"]), revisao: z.number().int().positive() }),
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
  const estado = await lerRelogio(db, janela);
  if (parsed.data.acao === "fonte") {
    const versao = parsed.data.fonte === "ao_vivo" ? process.env.SMTR_GTFS_VERSION ?? "" : "evento";
    if (parsed.data.fonte === "ao_vivo") {
      if (process.env.SMTR_AO_VIVO !== "1") return Response.json({ erro: "Fonte ao vivo ainda não habilitada neste ambiente" }, { status: 503 });
      await catalogoSmtr(db, versao);
    }
    await db.insert(relogioSimulado).values({ id: 1, instanteBase: new Date(estado.instanteBase), ancoraReal: new Date(estado.ancoraReal), velocidade: estado.velocidade, pausado: estado.pausado }).onConflictDoNothing();
    const [mudou] = await db.update(relogioSimulado).set({ fonte: parsed.data.fonte, versaoGtfs: versao, revisao: sql`${relogioSimulado.revisao} + 1` })
      .where(and(eq(relogioSimulado.id, 1), eq(relogioSimulado.revisao, parsed.data.revisao))).returning();
    if (!mudou) return Response.json({ erro: "A fonte foi alterada por outro operador; atualize a tela" }, { status: 409 });
    return Response.json(relogioParaJson(await lerRelogio(db, janela), janela, agora));
  }
  if (estado.fonte === "ao_vivo") return Response.json({ erro: "Controles de simulação só estão disponíveis na demonstração" }, { status: 409 });
  const conflito = validarContexto(req, { ...estado, instante: agora });
  if (conflito) return conflito;
  const novo = comandar(estado, parsed.data, janela, agora);
  if (!(await gravarRelogio(db, novo, estado))) return Response.json({ erro: "A fonte mudou durante o comando. Atualize a tela." }, { status: 409 });
  return Response.json(relogioParaJson({ ...estado, ...novo }, janela, agora));
}
