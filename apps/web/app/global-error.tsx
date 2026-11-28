"use client";

import "./globals.css";

/** Error in the root layout itself (#102): it replaces <html>, so it brings its own. */
export default function ErroGlobal({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="pt-BR" className="h-full">
      <body className="flex min-h-full flex-col">
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-6 py-16">
          <p className="kicker text-sm text-verde">Algo deu errado</p>
          <h1 className="text-3xl font-extrabold">O app não carregou</h1>
          <p className="text-text-muted">Tente de novo em instantes.</p>
          <button type="button" onClick={reset} className="btn-cta w-fit">
            Tentar de novo
          </button>
        </main>
      </body>
    </html>
  );
}
