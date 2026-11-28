import { headers } from "next/headers";
import Link from "next/link";
import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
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
      <header className="flex items-end justify-between gap-6">
        <div className="grid gap-1">
          <p className="kicker text-sm text-verde">SMTR / CCO</p>
          <h1 className="text-2xl font-extrabold">Mapa da operação</h1>
        </div>
        <RelogioOperador />
        <nav className="flex gap-4 text-sm font-semibold">
          <Link href="/operador" className="text-verde underline">
            Fila de incidentes
          </Link>
        </nav>
      </header>
      <Suspense fallback={<p>Carregando mapa…</p>}>
        <Conteudo />
      </Suspense>
    </main>
  );
}
