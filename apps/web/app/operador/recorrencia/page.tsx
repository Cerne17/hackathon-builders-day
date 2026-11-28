import { createDb } from "@repo/db";
import { headers } from "next/headers";
import { NavOperador } from "@/components/nav-operador";
import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { horaDaFaixa } from "@repo/incidentes";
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
/**
 * Saturdays A and B of the event came with swapped dates (03/01 and 10/01,
 * docs/evento/mobilidade/README.md), which read as two months earlier next to
 * the history days. Name them as the event does.
 */
const SABADOS_DO_EVENTO: Record<string, string> = { "2026-01-03": "sáb. A", "2026-01-10": "sáb. B" };
const data = (d: string) => SABADOS_DO_EVENTO[d] ?? d.split("-").reverse().slice(0, 2).join("/");

async function Relatorio() {
  await connection();
  const acesso = await exigirPapel("operador", await headers());
  if (!acesso.autorizado) {
    if (acesso.status === 401) redirect("/entrar");
    forbidden();
  }
  const r = await relatorioDeRecorrencia(createDb());
  if (!r.dias.length) {
    // For the team, not the operator: the table is filled offline by
    // `pnpm recorrencia:carregar` (needs the event dataset, ADR 0004).
    console.warn("recorrencia: recorrencia_eventos vazia; rode pnpm recorrencia:carregar");
    return (
      <section className="grid gap-2 rounded-md border border-surface-2 bg-surface p-6">
        <h2 className="text-lg font-extrabold">Relatório indisponível no momento</h2>
        <p className="text-sm text-text-muted">
          O relatório compara os sábados do histórico e ainda não foi gerado para este ambiente. Os incidentes e o mapa
          funcionam normalmente. Se precisar dele agora, avise a equipe técnica.
        </p>
      </section>
    );
  }
  const comSugestao = r.recorrencias.filter((x) => x.sugestao);
  return (
    <>
      <dl className="flex flex-wrap gap-x-10 gap-y-3 text-sm">
        <div>
          <dt className="text-text-muted">Sábados analisados</dt>
          <dd className="font-mono text-xl font-medium">{r.dias.length}</dd>
          <dd className="text-xs text-text-muted">{r.dias.map(data).join(", ")} · entre 10h e 11h30</dd>
        </div>
        <div>
          <dt className="text-text-muted">Problemas que se repetem</dt>
          <dd className="font-mono text-xl font-medium">{r.recorrencias.length}</dd>
          <dd className="text-xs text-text-muted">mesmo tipo, linha e ponto em 2 sábados ou mais</dd>
        </div>
        <div>
          <dt className="text-text-muted">Eventos detectados</dt>
          <dd className="font-mono text-xl font-medium">{r.eventos.toLocaleString("pt-BR")}</dd>
          <dd className="text-xs text-text-muted">calculado por regras fixas, sem IA</dd>
        </div>
      </dl>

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
                    {horaDaFaixa(x.faixa[0])}–{horaDaFaixa(x.faixa[1])}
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
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-4">
      <header className="grid gap-4 border-b border-surface-2 pb-4">
        <NavOperador atual="recorrencia" />
        <div className="grid gap-1">
          <h1 className="text-2xl font-extrabold">Problemas que se repetem</h1>
          <p className="text-sm text-text-muted">
            O que aconteceu na mesma linha e no mesmo ponto em vários sábados, para pedir reforço de frota ou ajuste de intervalo.
          </p>
        </div>
      </header>
      <Suspense fallback={<p>Carregando relatório…</p>}>
        <Relatorio />
      </Suspense>
    </main>
  );
}
