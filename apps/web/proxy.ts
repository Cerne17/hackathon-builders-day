import { NextResponse, type NextRequest } from "next/server";
import { exigirPapel } from "./lib/sessao";

export async function proxy(request: NextRequest) {
  // Reject the request before the App Router starts streaming its response.
  const acesso = await exigirPapel("operador", request.headers);
  if (acesso.autorizado) return NextResponse.next();
  if (acesso.status === 401) return NextResponse.redirect(new URL("/entrar", request.url));
  return new NextResponse(acesso.erro, {
    status: 403,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}

export const config = { matcher: "/operador/:path*" };
