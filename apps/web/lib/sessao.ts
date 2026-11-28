import { getAuth } from "./auth";

type Papel = "passageiro" | "operador";

export function lerSessao(headers: Headers) {
  return getAuth().api.getSession({ headers });
}

export async function exigirPapel(papel: Papel, headers: Headers) {
  const sessao = await lerSessao(headers);
  if (!sessao) return { autorizado: false, status: 401, erro: "Entre na sua conta." } as const;
  if (sessao.user.papel !== papel) {
    return { autorizado: false, status: 403, erro: "Seu perfil não tem acesso a esta área." } as const;
  }
  return { autorizado: true, usuario: sessao.user } as const;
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
