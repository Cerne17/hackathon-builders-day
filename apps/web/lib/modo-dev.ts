/**
 * Dev mode: open the operator panel without signing in, while the team tests
 * the rest of the product. The real sign-in stays as it is; this only adds a
 * second way in.
 *
 * On by default. Set `OPERADOR_SEM_LOGIN=0` in the environment to turn it off
 * (then only the operator account gets in). While on, anyone can open the
 * panel and decide incidents: decisions are recorded under the name below, so
 * they are told apart from a real operator's in `decisoes` and `decisoes.csv`.
 */

/** Cookie that marks this browser as "operator without sign-in". */
export const COOKIE_OPERADOR_DEV = "operador_sem_login";

export function operadorSemLoginLigado() {
  return process.env.OPERADOR_SEM_LOGIN !== "0";
}

/** Who the guards report as the operator in dev mode. */
export const OPERADOR_DEV = {
  id: "operador-sem-login",
  name: "Operador (modo dev, sem login)",
  email: "modo-dev@1565.cerne.pro",
  papel: "operador" as const,
};

/** True when dev mode is on and this request carries the dev-mode cookie. */
export function pedidoEmModoDev(headers: Headers) {
  if (!operadorSemLoginLigado()) return false;
  const cookie = headers.get("cookie") ?? "";
  return cookie.split(";").some((c) => c.trim() === `${COOKIE_OPERADOR_DEV}=1`);
}
