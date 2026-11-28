import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { operadorSemLoginLigado } from "@/lib/modo-dev";

export const metadata = { title: "Modo dev" };

type Props = { searchParams: Promise<{ erro?: string }> };

/** Password for the operator panel's dev mode (#104). A plain form: no client JS needed. */
export default function ModoDev(props: Props) {
  return (
    <Suspense>
      <Formulario {...props} />
    </Suspense>
  );
}

async function Formulario({ searchParams }: Props) {
  await connection();
  if (!operadorSemLoginLigado()) notFound();
  const { erro } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-8 py-16">
      <Link href="/" className="w-fit text-sm font-semibold text-verde underline">
        Início
      </Link>
      <h1 className="text-3xl font-extrabold">Painel do operador (modo dev)</h1>
      <p className="text-text-muted">Acesso de teste sem conta de operador. Informe a senha do modo dev.</p>
      <form method="post" action="/api/operador/modo-dev" className="grid gap-4 rounded-md border border-surface-2 bg-surface p-5">
        <label className="grid gap-2 text-sm font-semibold">
          Senha
          <input
            name="senha"
            type="password"
            required
            autoFocus
            autoComplete="off"
            className="rounded-md border border-surface-2 bg-ink px-3 py-2 font-normal"
          />
        </label>
        {erro && (
          <p role="alert" className="text-sm text-alerta">
            Senha incorreta.
          </p>
        )}
        <button type="submit" className="btn-cta">
          Entrar no painel
        </button>
      </form>
    </main>
  );
}
