import { NextResponse } from "next/server";
import { COOKIE_OPERADOR_DEV, operadorSemLoginLigado } from "@/lib/modo-dev";

/**
 * GET /api/operador/modo-dev          → opens the operator panel without signing in
 * GET /api/operador/modo-dev?sair=1   → leaves dev mode and goes back home
 * A plain link, so the home and sign-in pages can offer it. 404 when
 * `OPERADOR_SEM_LOGIN=0` (lib/modo-dev.ts).
 */
export function GET(req: Request) {
  const url = new URL(req.url);
  if (url.searchParams.has("sair")) {
    const r = NextResponse.redirect(new URL("/", url));
    r.cookies.delete(COOKIE_OPERADOR_DEV);
    return r;
  }
  if (!operadorSemLoginLigado()) return Response.json({ erro: "Modo dev desligado" }, { status: 404 });
  const r = NextResponse.redirect(new URL("/operador", url));
  r.cookies.set(COOKIE_OPERADOR_DEV, "1", {
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    path: "/",
    maxAge: 12 * 60 * 60,
  });
  return r;
}
