import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { NavOperador } from "@/components/nav-operador";
import { RelogioOperador } from "@/components/relogio-operador";
import { exigirPapel } from "@/lib/sessao";
import { MapaOperador } from "./mapa";

async function Conteudo() {
  await connection();
  const acesso = await exigirPapel("operador", await headers());
  if (!acesso.autorizado) {
    if (acesso.status === 401) redirect("/entrar");
    forbidden();
  }
  return <MapaOperador />;
}

export default function Pagina() {
  return (
    <main className="flex h-dvh w-full flex-col gap-4 px-6 py-4">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-surface-2 pb-3">
        <NavOperador atual="mapa" />
        <RelogioOperador compacto />
      </header>
      <Suspense fallback={<p>Carregando mapa…</p>}>
        <Conteudo />
      </Suspense>
    </main>
  );
}
