import { getAuth } from "./auth";
import { OPERADOR_DEV, pedidoEmModoDev } from "./modo-dev";

type Papel = "passageiro" | "operador";

export function lerSessao(headers: Headers) {
  return getAuth().api.getSession({ headers });
}

export async function exigirPapel(papel: Papel, headers: Headers) {
  const sessao = await lerSessao(headers);
  if (sessao?.user.papel === papel) return { autorizado: true, usuario: sessao.user, modoDev: false } as const;
  // Dev mode (lib/modo-dev.ts): the operator panel without signing in.
  if (papel === "operador" && pedidoEmModoDev(headers)) return { autorizado: true, usuario: OPERADOR_DEV, modoDev: true } as const;
  if (!sessao) return { autorizado: false, status: 401, erro: "Entre na sua conta." } as const;
  return { autorizado: false, status: 403, erro: "Seu perfil não tem acesso a esta área." } as const;
}

export async function exigirOperador(req: Request): Promise<Response | null> {
  const acesso = await exigirPapel("operador", req.headers);
  return acesso.autorizado ? null : Response.json({ erro: acesso.erro }, { status: acesso.status });
}

/** Any signed-in user, whatever the role: the passenger's own data (#22). */
export async function exigirLogin(headers: Headers) {
  const sessao = await lerSessao(headers);
  if (!sessao) return { autorizado: false, status: 401, erro: "Entre na sua conta." } as const;
  return { autorizado: true, usuario: sessao.user } as const;
}
