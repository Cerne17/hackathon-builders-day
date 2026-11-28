"use client";

import Link from "next/link";

/** Any client error on a screen (#102): PT-BR, brand look, one way back. */
export default function Erro({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-8 py-16">
      <p className="kicker text-sm text-text-muted">Algo deu errado</p>
      <h1 className="text-3xl font-extrabold">Esta tela não carregou</h1>
      <p className="text-text-muted">Tente de novo. Se continuar, volte ao início e abra a tela outra vez.</p>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" onClick={reset} className="btn-cta">
          Tentar de novo
        </button>
        <Link href="/" className="font-semibold text-verde underline">
          Voltar ao início
        </Link>
      </div>
    </main>
  );
}
