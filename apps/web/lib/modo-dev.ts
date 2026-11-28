import { createHmac, timingSafeEqual } from "node:crypto";
import { segredoDoServidor } from "./segredo";

/**
 * Dev mode: open the operator panel without an operator account, while the
 * team tests the rest of the product. The real sign-in stays as it is; this
 * only adds a second way in.
 *
 * On by default. Set `OPERADOR_SEM_LOGIN=0` in the environment to turn it off
 * (then only the operator account gets in). Since #104 it asks for a simple
 * password (`OPERADOR_SEM_LOGIN_SENHA`, default "1234"), so a passer-by cannot
 * spend AI credit, move the shared clock or publish alerts. Decisions are
 * recorded under the name below, so they are told apart from a real
 * operator's in `decisoes` and `decisoes.csv`.
 */

/** Cookie that marks this browser as "operator without sign-in". */
export const COOKIE_OPERADOR_DEV = "operador_sem_login";

export function operadorSemLoginLigado() {
  return process.env.OPERADOR_SEM_LOGIN !== "0";
}

const senhaModoDev = () => process.env.OPERADOR_SEM_LOGIN_SENHA || "1234";

/**
 * Cookie value: an HMAC of the password with the server secret. A cookie set
 * by hand does not pass, and changing the password signs everyone out.
 */
export function valorDoCookieModoDev(): string {
  return createHmac("sha256", segredoDoServidor() ?? "sem-segredo")
    .update(`modo-dev:${senhaModoDev()}`)
    .digest("base64url");
}

const iguais = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function senhaModoDevConfere(senha: string): boolean {
  return iguais(senha, senhaModoDev());
}

/** Who the guards report as the operator in dev mode. */
export const OPERADOR_DEV = {
  id: "operador-sem-login",
  name: "Operador (modo dev, sem login)",
  email: "modo-dev@1565.cerne.pro",
  papel: "operador" as const,
};

/** True when dev mode is on and this request carries a valid dev-mode cookie. */
export function pedidoEmModoDev(headers: Headers) {
  if (!operadorSemLoginLigado()) return false;
  const prefixo = `${COOKIE_OPERADOR_DEV}=`;
  const valor = (headers.get("cookie") ?? "")
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(prefixo))
    ?.slice(prefixo.length);
  return !!valor && iguais(decodeURIComponent(valor), valorDoCookieModoDev());
}
