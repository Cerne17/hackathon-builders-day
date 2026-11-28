import Link from "next/link";

/** 404 in PT-BR with the brand look (#102). */
export default function NaoEncontrado() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-6 py-16">
      <p className="kicker text-sm text-verde">Erro 404</p>
      <h1 className="text-3xl font-extrabold">Página não encontrada</h1>
      <p className="text-text-muted">O endereço pode estar errado ou a página mudou de lugar.</p>
      <nav className="flex flex-wrap gap-4">
        <Link href="/passageiro" className="btn-cta">
          Sou passageiro
        </Link>
        <Link href="/operador" className="self-center font-semibold text-verde underline">
          Sou operador da SMTR
        </Link>
      </nav>
    </main>
  );
}
