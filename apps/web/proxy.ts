import { NextResponse, type NextRequest } from "next/server";
import { exigirPapel } from "./lib/sessao";

export async function proxy(request: NextRequest) {
  // Reject the request before the App Router starts streaming its response.
  const acesso = await exigirPapel("operador", request.headers);
  if (acesso.autorizado) return NextResponse.next();
  if (acesso.status === 401) return NextResponse.redirect(new URL("/entrar", request.url));
  // Signed in with another role (e.g. passenger): send them to sign in as an
  // operator instead of a dead-end plain-text 403. Signing in again replaces
  // the session. The /api/operador/* routes still answer 403 JSON on their own.
  return NextResponse.redirect(new URL("/entrar?motivo=operador", request.url));
}

export const config = { matcher: "/operador/:path*" };
