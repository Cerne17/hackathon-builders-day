import Link from "next/link";

export default function OperadorProibido() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-12">
      <h1 className="text-3xl font-extrabold">Acesso restrito</h1>
      <p>O painel é reservado a contas de operador.</p>
      <Link href="/conta" className="w-fit font-semibold text-verde underline">Minha conta</Link>
    </main>
  );
}
