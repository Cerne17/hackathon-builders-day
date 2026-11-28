import { and, createDb, eq, gte, lte, or, relatos, sql } from "@repo/db";
import { type RespostaRelato, corpoRelato } from "@repo/shared";
import { z } from "zod";
import { criarLimite, ipDe } from "@/lib/limite";
import { erroConsulta } from "@/lib/passageiro";
import { contextoHttp, validarContexto } from "@/lib/relogio";

/** At most 5 reports per client every 10 real minutes (#103): reports feed the operator's panel. */
const limite = criarLimite({ maximo: 5, janelaMs: 10 * 60_000 });

/** Window for counting similar reports, in simulated time. */
const JANELA_MS = 15 * 60_000;

/**
 * POST /api/relatos { tipo, servico?, shapeId?, stopId?, idVeiculo?, lat?, lon?, texto? }
 * A passenger reports a problem on the trip (shooting, fire, breakdown, delay…).
 * Stored as a candidate at the simulated instant, with no user data. Returns how
 * many similar reports the same line or stop got in the last 15 minutes.
 */
export async function POST(req: Request) {
  if (!limite.permitir(ipDe(req))) {
    return Response.json({ erro: "Muitos relatos em pouco tempo. Tente de novo em alguns minutos." }, { status: 429 });
  }
  const q = corpoRelato.safeParse(await req.json().catch(() => null));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));
  const r = q.data;
  const db = createDb();
  const contexto = await contextoHttp(db);
  if (contexto instanceof Response) return contexto;
  const conflito = validarContexto(req, contexto);
  if (conflito) return conflito;
  const T = contexto.instante;
  const instante = new Date(T);

  const [novo] = await db
    .insert(relatos)
    .values({ ...r, texto: r.texto || null, instante, fonte: contexto.fonte })
    .returning({ id: relatos.id });

  const mesmoLugar = [r.servico && eq(relatos.servico, r.servico), r.stopId && eq(relatos.stopId, r.stopId)].filter(
    (x): x is NonNullable<typeof x> & object => Boolean(x),
  );
  let parecidos = 0;
  if (mesmoLugar.length) {
    const [c] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(relatos)
      .where(
        and(
          eq(relatos.tipo, r.tipo),
          eq(relatos.fonte, contexto.fonte),
          gte(relatos.instante, new Date(T - JANELA_MS)),
          lte(relatos.instante, instante),
          or(...mesmoLugar),
          sql`${relatos.id} <> ${novo.id}`,
        ),
      );
    parecidos = c?.n ?? 0;
  }

  const resposta: RespostaRelato = { id: novo.id, instante: instante.toISOString(), parecidos };
  return Response.json(resposta, { status: 201 });
}
