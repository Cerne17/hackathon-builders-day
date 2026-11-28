"use client";

import Link from "next/link";
import { useEffect } from "react";

/** Any error inside a page (#102): PT-BR, brand look, try again, ways out. */
export default function Erro({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-6 py-16">
      <p className="kicker text-sm text-verde">Algo deu errado</p>
      <h1 className="text-3xl font-extrabold">Não conseguimos mostrar esta tela</h1>
      <p className="text-text-muted">Pode ter sido uma falha momentânea. Tente de novo; se continuar, volte ao início.</p>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={reset} className="btn-cta">
          Tentar de novo
        </button>
        <Link href="/passageiro" className="font-semibold text-verde underline">
          Ir para o passageiro
        </Link>
        <Link href="/" className="font-semibold text-verde underline">
          Início
        </Link>
      </div>
      {error.digest && <p className="font-mono text-xs text-text-muted">Código: {error.digest}</p>}
    </main>
  );
}
