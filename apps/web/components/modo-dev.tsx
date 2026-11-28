/** Dev mode (lib/modo-dev.ts): straight to the operator panel, no sign-in. A plain <a>: the target is a route handler. */
export function AtalhoModoDev() {
  return (
    <a href="/api/operador/modo-dev" className="relative z-10 w-fit text-sm font-semibold text-verde underline">
      Entrar no painel do operador sem login (modo dev)
    </a>
  );
}
