import { createDb } from "@repo/db";
import { listarHistorico } from "@/lib/conta";
import { exigirLogin } from "@/lib/sessao";

/**
 * GET /api/historico — routes the signed-in user looked up, newest first.
 * Entries are written by /api/rotas itself, so the routes screen needs no extra call.
 */
export async function GET(req: Request) {
  const acesso = await exigirLogin(req.headers);
  if (!acesso.autorizado) return Response.json({ erro: acesso.erro }, { status: acesso.status });
  return Response.json({ trajetos: await listarHistorico(createDb(), acesso.usuario.id) });
}
