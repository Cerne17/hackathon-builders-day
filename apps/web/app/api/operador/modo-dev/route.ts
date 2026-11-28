import { NextResponse } from "next/server";
import { COOKIE_OPERADOR_DEV, operadorSemLoginLigado, senhaModoDevConfere, valorDoCookieModoDev } from "@/lib/modo-dev";

/**
 * GET  /api/operador/modo-dev          → the password form (/modo-dev)
 * GET  /api/operador/modo-dev?sair=1   → leaves dev mode and goes back home
 * POST /api/operador/modo-dev (form: senha) → right password: dev-mode cookie
 *      and the operator panel; wrong: back to the form with an error (#104).
 * 404 when `OPERADOR_SEM_LOGIN=0` (lib/modo-dev.ts).
 */
export function GET(req: Request) {
  const url = new URL(req.url);
  if (url.searchParams.has("sair")) {
    const r = NextResponse.redirect(new URL("/", url));
    r.cookies.delete(COOKIE_OPERADOR_DEV);
    return r;
  }
  if (!operadorSemLoginLigado()) return Response.json({ erro: "Modo dev desligado" }, { status: 404 });
  return NextResponse.redirect(new URL("/modo-dev", url));
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!operadorSemLoginLigado()) return Response.json({ erro: "Modo dev desligado" }, { status: 404 });
  const form = await req.formData().catch(() => null);
  const senha = form?.get("senha");
  if (typeof senha !== "string" || !senhaModoDevConfere(senha)) {
    // 303: the browser follows with a GET, so a reload does not resend the form.
    return NextResponse.redirect(new URL("/modo-dev?erro=1", url), 303);
  }
  const r = NextResponse.redirect(new URL("/operador", url), 303);
  r.cookies.set(COOKIE_OPERADOR_DEV, valorDoCookieModoDev(), {
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    path: "/",
    maxAge: 12 * 60 * 60,
  });
  return r;
}
