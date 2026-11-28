import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { HistoricoDeTrajetos, MeusFavoritos } from "@/components/conta";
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
      <section aria-labelledby="favoritos" className="grid gap-3">
        <h2 id="favoritos" className="text-xl font-extrabold">Favoritos</h2>
        <MeusFavoritos />
      </section>
      <section aria-labelledby="trajetos" className="grid gap-3">
        <h2 id="trajetos" className="text-xl font-extrabold">Trajetos recentes</h2>
        <HistoricoDeTrajetos />
      </section>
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
