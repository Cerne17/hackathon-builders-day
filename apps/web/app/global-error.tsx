"use client";

import "./globals.css";

/** Error in the root layout itself: replaces the whole document (#102). */
export default function ErroGlobal({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="pt-BR">
      <body className="flex min-h-full flex-col">
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-8 py-16">
          <h1 className="text-3xl font-extrabold">O site não carregou</h1>
          <p>Tente de novo em alguns segundos.</p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={reset} className="btn-cta">
              Tentar de novo
            </button>
            {/* A plain link: the app shell itself failed, so skip client navigation. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="font-semibold underline">
              Voltar ao início
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
