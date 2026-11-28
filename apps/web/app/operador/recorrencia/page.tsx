import { createDb } from "@repo/db";
import { headers } from "next/headers";
import Link from "next/link";
import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { relatorioDeRecorrencia } from "@/lib/recorrencia";
import { exigirPapel } from "@/lib/sessao";

const TIPO: Record<string, string> = {
  atraso: "Atraso",
  viagem_nao_saiu: "Viagem não saiu",
  desvio: "Desvio de traçado",
  comboio: "Comboio",
  buraco: "Buraco de intervalo",
  gps_mudo: "GPS mudo",
};
const data = (d: string) => d.split("-").reverse().slice(0, 2).join("/");

async function Relatorio() {
  await connection();
  const acesso = await exigirPapel("operador", await headers());
  if (!acesso.autorizado) {
    if (acesso.status === 401) redirect("/entrar");
    forbidden();
  }
  const r = await relatorioDeRecorrencia(createDb());
  if (!r.dias.length)
    return (
      <p className="rounded-md border border-surface-2 bg-surface p-4 text-sm">
        Relatório ainda não carregado. Rode <code className="font-mono">pnpm recorrencia:carregar</code> com o dataset do evento
        (<code className="font-mono">pnpm data:fetch</code>).
      </p>
    );
  const comSugestao = r.recorrencias.filter((x) => x.sugestao);
  return (
    <>
      <p className="text-sm text-text-muted">
        {r.eventos} eventos do detector em {r.dias.length} sábados ({r.dias.map(data).join(", ")}), janela de 10h às 11h30.
        Mesmo tipo de evento, na mesma linha e ponto, em dois sábados ou mais. Código determinístico, sem agente.
      </p>

      <section className="grid gap-3">
        <h2 className="text-xl font-extrabold">Pedidos para o superior ({comSugestao.length})</h2>
        <p className="text-sm text-text-muted">
          Sugestões, não ações: reforço de frota ou ajuste de intervalo dependem da decisão de quem gere a linha.
        </p>
        <ul className="grid gap-2">
          {comSugestao.slice(0, 20).map((x) => (
            <li key={`${x.servico}|${x.stopId}|${x.tipo}`} className="rounded-md border border-surface-2 bg-surface p-3 text-sm">
              <p className="font-semibold">
                Linha {x.servico}: {TIPO[x.tipo]?.toLowerCase() ?? x.tipo}
                {x.nomePonto ? ` no ponto ${x.nomePonto}` : ""} em {x.dias.length} de {x.totalDias} sábados
              </p>
              <p className="mt-1">{x.sugestao}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-3">
        <h2 className="text-xl font-extrabold">Recorrência por linha e ponto</h2>
        <div className="overflow-x-auto rounded-md border border-surface-2">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-2/50">
              <tr>
                <th className="px-3 py-2">Linha</th>
                <th className="px-3 py-2">Tipo</th>
                <th className="px-3 py-2">Ponto</th>
                <th className="px-3 py-2">Sábados</th>
                <th className="px-3 py-2">Eventos</th>
                <th className="px-3 py-2">Horário</th>
              </tr>
            </thead>
            <tbody>
              {r.recorrencias.slice(0, 200).map((x) => (
                <tr key={`${x.servico}|${x.stopId}|${x.tipo}`} className="border-t border-surface-2">
                  <td className="px-3 py-2 font-semibold">{x.servico}</td>
                  <td className="px-3 py-2">{TIPO[x.tipo] ?? x.tipo}</td>
                  <td className="px-3 py-2">{x.nomePonto ?? "linha inteira"}</td>
                  <td className="px-3 py-2 font-mono">
                    {x.dias.length}/{x.totalDias} <span className="text-text-muted">({x.dias.map(data).join(", ")})</span>
                  </td>
                  <td className="px-3 py-2 font-mono">{x.eventos}</td>
                  <td className="px-3 py-2 font-mono">
                    {x.faixaHoras[0]}h–{x.faixaHoras[1]}h
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export default function Pagina() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-8 py-8">
      <header className="grid gap-1">
        <Link href="/operador" className="w-fit text-sm font-semibold text-verde underline">
          Fila de incidentes
        </Link>
        <p className="kicker text-sm text-verde">SMTR / CCO</p>
        <h1 className="text-3xl font-extrabold">Relatório de recorrência</h1>
      </header>
      <Suspense fallback={<p>Carregando relatório…</p>}>
        <Relatorio />
      </Suspense>
    </main>
  );
}
