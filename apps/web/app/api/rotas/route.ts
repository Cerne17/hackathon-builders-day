import { createDb } from "@repo/db";
import { consultaRotas } from "@repo/shared";
import { after } from "next/server";
import { z } from "zod";
import { planejarRotas } from "@/lib/consultas-passageiro";
import { registrarTrajeto } from "@/lib/conta";
import { erroConsulta } from "@/lib/passageiro";
import { contextoHttp } from "@/lib/relogio";
import { lerSessao } from "@/lib/sessao";

/**
 * GET /api/rotas?de=<lat,lon|stop_id>&para=<lat,lon|stop_id>&t=<ISO>&k=<1..5>
 * Fastest route and fewest-transfers route (ADR 0007), with alerts on the
 * lines and stops they use. First boarding waits come from the real ETA.
 * Signed-in users also get the lookup saved in their history (/api/historico).
 */
export async function GET(req: Request) {
  const q = consultaRotas.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));

  const db = createDb();
  const contexto = await contextoHttp(db, q.data.t);
  if (contexto instanceof Response) return contexto;
  const T = contexto.instante;
  const r = await planejarRotas(db, { de: q.data.de, para: q.data.para, T, contexto, k: q.data.k });
  if (!r) return Response.json({ erro: "Ponto de origem ou destino não encontrado" }, { status: 404 });

  // Signed-in users get the lookup in their history (#22), only when a route
  // was found (#105). Runs after the response; a failure never breaks the route.
  if (r.maisRapida || r.menosBaldeacoes) {
    const params = new URL(req.url).searchParams;
    after(async () => {
      try {
        const sessao = await lerSessao(req.headers);
        if (sessao) await registrarTrajeto(db, sessao.user.id, params.get("de")!.trim(), params.get("para")!.trim());
      } catch (e) {
        console.error("historico: falha ao registrar trajeto", e);
      }
    });
  }

  return Response.json({ instante: new Date(T).toISOString(), ...r });
}
