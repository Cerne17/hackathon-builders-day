import { createDb } from "@repo/db";
import { LIMITE_FAVORITOS, novoFavorito, removerFavorito } from "@repo/shared";
import { z } from "zod";
import { desfavoritar, favoritar, listarFavoritos, refExiste } from "@/lib/conta";
import { exigirLogin } from "@/lib/sessao";

const naoAutorizado = (a: { status: number; erro: string }) => Response.json({ erro: a.erro }, { status: a.status });

/** GET /api/favoritos — the signed-in user's favorite stops and lines, newest first. */
export async function GET(req: Request) {
  const acesso = await exigirLogin(req.headers);
  if (!acesso.autorizado) return naoAutorizado(acesso);
  return Response.json({ favoritos: await listarFavoritos(createDb(), acesso.usuario.id) });
}

/** POST /api/favoritos { tipo: "ponto" | "linha", ref, rotulo } — favorite (or relabel) a stop or line. */
export async function POST(req: Request) {
  const acesso = await exigirLogin(req.headers);
  if (!acesso.autorizado) return naoAutorizado(acesso);
  const parsed = novoFavorito.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ erro: "Favorito inválido", detalhes: z.treeifyError(parsed.error) }, { status: 400 });

  const db = createDb();
  if (!(await refExiste(db, parsed.data.tipo, parsed.data.ref))) {
    return Response.json({ erro: parsed.data.tipo === "ponto" ? "Ponto não encontrado" : "Linha não encontrada" }, { status: 404 });
  }
  if (!(await favoritar(db, acesso.usuario.id, parsed.data))) {
    return Response.json({ erro: `Limite de ${LIMITE_FAVORITOS} favoritos atingido` }, { status: 409 });
  }
  return Response.json({ favoritos: await listarFavoritos(db, acesso.usuario.id) }, { status: 201 });
}

/** DELETE /api/favoritos?tipo=<ponto|linha>&ref=<id> — remove a favorite. Removing one that is not there is fine. */
export async function DELETE(req: Request) {
  const acesso = await exigirLogin(req.headers);
  if (!acesso.autorizado) return naoAutorizado(acesso);
  const parsed = removerFavorito.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return Response.json({ erro: "Informe tipo e ref", detalhes: z.treeifyError(parsed.error) }, { status: 400 });

  const db = createDb();
  await desfavoritar(db, acesso.usuario.id, parsed.data);
  return Response.json({ favoritos: await listarFavoritos(db, acesso.usuario.id) });
}
