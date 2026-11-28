import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { lerSessao } from "@/lib/sessao";
import { Sair } from "./sair";

async function ContaAutenticada() {
  await connection();
  const sessao = await lerSessao(await headers());
  if (!sessao) redirect("/entrar");

  return (
    <>
      <p>{sessao.user.name}</p>
      {sessao.user.papel === "operador" && (
        <Link href="/operador" className="w-fit font-semibold text-verde underline">Painel do operador</Link>
      )}
      <Sair />
    </>
  );
}

export default function Conta() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-12">
      <Link href="/" className="w-fit text-sm font-semibold text-verde underline">Início</Link>
      <h1 className="text-3xl font-extrabold">Minha conta</h1>
      <Suspense fallback={<p>Carregando conta…</p>}>
        <ContaAutenticada />
      </Suspense>
    </main>
  );
}
