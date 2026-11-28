import Link from "next/link";

/** 404 in PT-BR (#102), pointing to the two entry points. */
export default function NaoEncontrado() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-8 py-16">
      <p className="kicker text-sm text-text-muted">Erro 404</p>
      <h1 className="text-3xl font-extrabold">Página não encontrada</h1>
      <p className="text-text-muted">O endereço pode estar errado ou a página mudou de lugar.</p>
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/passageiro" className="btn-cta">
          App do passageiro
        </Link>
        <Link href="/operador" className="font-semibold text-verde underline">
          Painel do operador
        </Link>
      </div>
    </main>
  );
}
