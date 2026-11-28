import { headers } from "next/headers";
import Link from "next/link";
import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { exigirPapel } from "@/lib/sessao";
import { Sair } from "../conta/sair";

async function OperadorAutenticado() {
  await connection();
  const acesso = await exigirPapel("operador", await headers());
  if (!acesso.autorizado) {
    if (acesso.status === 401) redirect("/entrar");
    forbidden();
  }

  return (
    <>
      <p>{acesso.usuario.name}</p>
      <Sair />
    </>
  );
}

export default function Operador() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-6 py-12">
      <Link href="/" className="w-fit text-sm font-semibold text-verde underline">Início</Link>
      <h1 className="text-3xl font-extrabold">Painel do operador</h1>
      <Suspense fallback={<p>Carregando painel…</p>}>
        <OperadorAutenticado />
      </Suspense>
    </main>
  );
}
