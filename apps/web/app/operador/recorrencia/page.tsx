import { createDb } from "@repo/db";
import { headers } from "next/headers";
import { NavOperador } from "@/components/nav-operador";
import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { type Destinatario, horaDaFaixa } from "@repo/incidentes";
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
/** What each type means for whoever reads the report, in one clause. */
const SIGNIFICA: Record<string, string> = {
  comboio: "ônibus da mesma linha chegando juntos e depois uma espera longa: falta regularidade, não necessariamente frota",
  buraco: "intervalo bem maior que o normal entre dois ônibus: falta ônibus na rua",
  desvio: "o ônibus fora do traçado cadastrado",
  gps_mudo: "veículo sem enviar posição",
  viagem_nao_saiu: "viagem programada que não partiu",
  atraso: "ônibus mais lento que o histórico do trecho",
};
const PARA: Record<Destinatario, { titulo: string; nota: string }> = {
  superior: { titulo: "Superior da linha", nota: "frota e intervalo: decisão de quem gere a linha" },
  dados: { titulo: "Equipe de dados (GTFS)", nota: "desvio que se repete em todos os dias costuma ser itinerário desatualizado, não incidente" },
  operadora: { titulo: "Operadora", nota: "partida de viagens e equipamento embarcado" },
};
/**
 * Saturdays A and B of the event came with swapped dates (03/01 and 10/01,
 * docs/evento/mobilidade/README.md), which read as two months earlier next to
 * the history days. Name them as the event does; any other day shows its
 * weekday and date ("ter. 10/03"), whatever days the report compares.
 */
const DIAS_DO_EVENTO: Record<string, string> = { "2026-01-03": "sáb. A", "2026-01-10": "sáb. B" };
const SEMANA = ["dom.", "seg.", "ter.", "qua.", "qui.", "sex.", "sáb."];
const data = (d: string) =>
  DIAS_DO_EVENTO[d] ?? `${SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.split("-").reverse().slice(0, 2).join("/")}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const n = (x: number) => x.toLocaleString("pt-BR");
const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Sequential ramp, one hue: Tailwind needs the literal class names. */
const RAMPA = ["", "bg-verde/10", "bg-verde/20", "bg-verde/30", "bg-verde/45"];
const nivel = (v: number, max: number) => (v <= 0 || max <= 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));

function Calor({ linhas, colunas, valores, titulo }: { linhas: string[]; colunas: string[]; valores: number[][]; titulo: string }) {
  const max = Math.max(0, ...valores.flat());
  const totCol = colunas.map((_, j) => soma(valores.map((l) => l[j])));
  return (
    <div className="overflow-x-auto rounded-md border border-surface-2 bg-surface">
      <table className="w-full border-separate border-spacing-0.5 p-1 text-right text-sm">
        <caption className="sr-only">{titulo}</caption>
        <thead>
          <tr className="text-xs text-text-muted">
            <th className="px-2 py-1 text-left font-medium">Tipo</th>
            {colunas.map((c) => (
              <th key={c} className="px-2 py-1 font-medium whitespace-nowrap">
                {c}
              </th>
            ))}
            <th className="px-2 py-1 font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={l}>
              <th className="px-2 py-1.5 text-left font-medium whitespace-nowrap">{l}</th>
              {valores[i].map((v, j) => (
                <td key={j} title={`${l} · ${colunas[j]}: ${v} eventos`} className={`rounded-sm px-2 py-1.5 font-mono ${RAMPA[nivel(v, max)]} ${v ? "" : "text-text-muted"}`}>
                  {v}
                </td>
              ))}
              <td className="px-2 py-1.5 font-mono font-medium">{soma(valores[i])}</td>
            </tr>
          ))}
          <tr className="text-text-muted">
            <th className="px-2 py-1.5 text-left font-medium">Total</th>
            {totCol.map((v, j) => (
              <td key={j} className="px-2 py-1.5 font-mono">
                {v}
              </td>
            ))}
            <td className="px-2 py-1.5 font-mono font-medium text-text">{soma(totCol)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** One square per day compared: filled when the line or stop had events that day. */
function Faixa({ porDia, dias }: { porDia: number[]; dias: string[] }) {
  const max = Math.max(1, ...porDia);
  return (
    <span className="inline-flex gap-1" aria-label={`eventos em ${porDia.filter(Boolean).length} de ${dias.length} dias`}>
      {porDia.map((v, i) => (
        <span
          key={dias[i]}
          title={`${data(dias[i])}: ${v} eventos`}
          className={`size-3.5 rounded-[3px] ${v ? ["bg-verde/30", "bg-verde/55", "bg-verde/80", "bg-verde"][Math.min(3, Math.ceil((v / max) * 4) - 1)] : "border border-surface-2"}`}
        />
      ))}
    </span>
  );
}

function Indicador({ rotulo, valor, nota, destaque }: { rotulo: string; valor: string; nota: string; destaque?: boolean }) {
  return (
    <div className="grid content-start gap-1 rounded-md border border-surface-2 bg-surface p-4">
      <dt className="text-sm text-text-muted">{rotulo}</dt>
      <dd className="font-mono text-2xl font-medium">{valor}</dd>
      {destaque && <dd aria-hidden className="h-1 w-14 rounded-pill bg-esmeralda" />}
      <dd className="text-xs text-text-muted">{nota}</dd>
    </div>
  );
}

function Secao({ titulo, descricao, children }: { titulo: string; descricao?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3">
      <div className="grid gap-1">
        <h2 className="text-xl font-extrabold">{titulo}</h2>
        {descricao && <p className="text-sm text-text-muted">{descricao}</p>}
      </div>
      {children}
    </section>
  );
}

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
          O relatório compara os dias do histórico e ainda não foi gerado para este ambiente. Os incidentes e o mapa
          funcionam normalmente. Se precisar dele agora, avise a equipe técnica.
        </p>
      </section>
    );
  }
  const p = r.panorama;
  const total = r.dias.length;
  const rotulosDias = r.dias.map(data);
  // Hours covered, from the report's own 15-minute slots (whatever the data holds).
  const horario = p.faixas.length ? `${horaDaFaixa(p.faixas[0])} às ${horaDaFaixa(p.faixas[p.faixas.length - 1] + 15)}` : "";
  const totaisDia = r.dias.map((_, i) => soma(p.tipos.map((t) => p.porTipoDia[t][i])));
  const totaisFaixa = p.faixas.map((_, j) => soma(p.tipos.map((t) => p.porTipoFaixa[t][j])));
  // The last slot can be cut by the end of the data: keep it out of the peak and the mean.
  const faixasCheias = totaisFaixa.map((v, j) => ({ v, j })).filter((x) => x.v >= Math.max(...totaisFaixa) / 2);
  const pico = faixasCheias.reduce((a, b) => (b.v > a.v ? b : a), faixasCheias[0]);
  const mediaFaixa = soma(faixasCheias.map((x) => x.v)) / faixasCheias.length;
  const diaMin = totaisDia.indexOf(Math.min(...totaisDia));
  const diaMax = totaisDia.indexOf(Math.max(...totaisDia));
  const tipo0 = p.tipos[0];
  const cronicas = p.linhas.filter((l) => l.diasComEvento === total);
  const cronicasDesvio = cronicas.filter((l) => l.tipoPrincipal === "desvio").length;
  const maxEventosLinha = Math.max(1, ...p.linhas.map((l) => l.eventos));

  // Requests by who decides: line-level patterns plus the stop-level ones that the detail table already suggests.
  const pedidos: Record<Destinatario, { chave: string; titulo: string; texto: string; dias: number; eventos: number }[]> = { superior: [], dados: [], operadora: [] };
  for (const l of p.linhas) {
    if (!l.acao) continue;
    pedidos[l.acao.para].push({
      chave: `l|${l.servico}`,
      titulo: `Linha ${l.servico}: ${TIPO[l.tipoPrincipal]?.toLowerCase()} em ${l.diasComEvento} de ${total} dias`,
      texto: `${l.acao.texto[0].toUpperCase()}${l.acao.texto.slice(1)}. ${l.eventos} eventos, ${pct(l.fracaoPrincipal)} deles deste tipo.`,
      dias: l.diasComEvento,
      eventos: l.eventos,
    });
  }
  for (const x of r.recorrencias) {
    if (!x.sugestao || !x.stopId) continue;
    pedidos.superior.push({
      chave: `p|${x.servico}|${x.stopId}|${x.tipo}`,
      titulo: `Linha ${x.servico}: ${TIPO[x.tipo]?.toLowerCase()} no ponto ${x.nomePonto} em ${x.dias.length} de ${total} dias`,
      texto: x.sugestao,
      dias: x.dias.length,
      eventos: x.eventos,
    });
  }
  for (const k of Object.keys(pedidos) as Destinatario[]) pedidos[k].sort((a, b) => b.dias - a.dias || b.eventos - a.eventos);

  const insights = [
    {
      titulo: `${TIPO[tipo0]} é ${pct(soma(p.porTipoDia[tipo0]) / p.eventos)} dos eventos`,
      texto: `${(SIGNIFICA[tipo0] ?? "").replace(/^./, (c) => c.toUpperCase())}. ${p.tipos[1] ? `Em seguida vem ${TIPO[p.tipos[1]]?.toLowerCase()} (${pct(soma(p.porTipoDia[p.tipos[1]]) / p.eventos)}).` : ""}`,
    },
    {
      titulo: `${pct(Math.min(10, p.linhasAfetadas) / p.linhasAfetadas)} das linhas, ${pct(p.fracaoTop10)} dos eventos`,
      texto: `As 10 linhas mais afetadas, de ${p.linhasAfetadas} com algum evento, concentram ${pct(p.fracaoTop10)} dos problemas: é por elas que um ajuste rende mais.`,
    },
    {
      titulo: `${cronicas.length} linhas com problema em todos os ${total} dias`,
      texto: cronicasDesvio
        ? `${cronicasDesvio} delas por desvio de traçado: quando o desvio se repete em todos os dias, o itinerário cadastrado no GTFS provavelmente está desatualizado.`
        : "São candidatas a ajuste permanente de programação, não a resposta pontual.",
    },
    {
      titulo:
        pico.v <= mediaFaixa * 1.25
          ? "Sem horário de pico dentro da janela"
          : `Pico entre ${horaDaFaixa(p.faixas[pico.j])} e ${horaDaFaixa(p.faixas[pico.j] + 15)}`,
      texto: `A faixa mais carregada (${horaDaFaixa(p.faixas[pico.j])}, ${pico.v} eventos) fica ${pct(pico.v / mediaFaixa - 1)} acima da média das faixas. Entre os dias, o total vai de ${n(totaisDia[diaMin])} (${rotulosDias[diaMin]}) a ${n(totaisDia[diaMax])} (${rotulosDias[diaMax]}).`,
    },
  ];

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Indicador rotulo="Dias analisados" valor={String(total)} nota={`${rotulosDias.join(", ")} · ${horario}`} />
        <Indicador rotulo="Eventos detectados" valor={n(p.eventos)} nota={`${n(Math.round(p.eventos / total))} por dia, por regras fixas (sem IA)`} />
        <Indicador rotulo="Linhas afetadas" valor={n(p.linhasAfetadas)} nota="com pelo menos um evento em algum dia" />
        <Indicador rotulo="Linhas crônicas" valor={String(cronicas.length)} nota={`problema em todos os ${total} dias`} destaque />
        <Indicador rotulo="Concentração" valor={pct(p.fracaoTop10)} nota="dos eventos nas 10 linhas mais afetadas" />
      </dl>

      <Secao titulo="O que os dados mostram">
        <ul className="grid gap-3 md:grid-cols-2">
          {insights.map((i) => (
            <li key={i.titulo} className="grid content-start gap-1 rounded-md border border-surface-2 bg-surface p-4 text-sm">
              <p className="font-bold text-verde">{i.titulo}</p>
              <p>{i.texto}</p>
            </li>
          ))}
        </ul>
      </Secao>

      <Secao titulo="Quando acontece" descricao="Eventos por tipo. Quanto mais escura a célula, mais eventos; passe o mouse para ver o detalhe.">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="grid gap-2">
            <h3 className="text-sm font-bold">Por dia</h3>
            <Calor titulo="Eventos por tipo e dia" linhas={p.tipos.map((t) => TIPO[t] ?? t)} colunas={rotulosDias} valores={p.tipos.map((t) => p.porTipoDia[t])} />
          </div>
          <div className="grid gap-2">
            <h3 className="text-sm font-bold">Por faixa de 15 minutos (soma dos dias)</h3>
            <Calor
              titulo="Eventos por tipo e faixa de horário"
              linhas={p.tipos.map((t) => TIPO[t] ?? t)}
              colunas={p.faixas.map(horaDaFaixa)}
              valores={p.tipos.map((t) => p.porTipoFaixa[t])}
            />
            <p className="text-xs text-text-muted">A última faixa pode estar incompleta: os dados podem terminar antes do fim dela.</p>
          </div>
        </div>
      </Secao>

      <Secao
        titulo="Linhas"
        descricao="Ordenadas pelo número de dias com evento e depois pelo volume. Cada quadrado é um dia; mais escuro, mais eventos."
      >
        <div className="overflow-x-auto rounded-md border border-surface-2 bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-2/50 text-xs text-text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Linha</th>
                <th className="px-3 py-2 font-medium">Dias ({rotulosDias.join(" · ")})</th>
                <th className="px-3 py-2 font-medium">Eventos</th>
                <th className="px-3 py-2 font-medium">Por dia</th>
                <th className="px-3 py-2 font-medium">Problema principal</th>
                <th className="px-3 py-2 font-medium">Encaminhar para</th>
              </tr>
            </thead>
            <tbody>
              {p.linhas.slice(0, 15).map((l) => (
                <tr key={l.servico} className="border-t border-surface-2">
                  <td className="px-3 py-2 font-semibold">{l.servico}</td>
                  <td className="px-3 py-2">
                    <Faixa porDia={l.porDia} dias={r.dias} />
                  </td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2">
                      <span className="w-6 text-right font-mono">{l.eventos}</span>
                      <span aria-hidden className="h-2 rounded-r-sm bg-verde" style={{ width: `${(l.eventos / maxEventosLinha) * 6}rem` }} />
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono">{(l.eventos / total).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</td>
                  <td className="px-3 py-2">
                    {TIPO[l.tipoPrincipal]} <span className="text-text-muted">({pct(l.fracaoPrincipal)})</span>
                  </td>
                  <td className="px-3 py-2 text-text-muted">{l.acao ? PARA[l.acao.para].titulo : `acompanhar (${l.diasComEvento} de ${total})`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Secao>

      <Secao titulo="Pedidos por responsável" descricao="Sugestões, não ações: cada pedido depende da decisão de quem responde por ele.">
        <div className="grid gap-4 lg:grid-cols-3">
          {(Object.keys(PARA) as Destinatario[]).map((k) => (
            <div key={k} className="grid content-start gap-2">
              <div>
                <h3 className="font-bold">
                  {PARA[k].titulo} <span className="font-mono text-text-muted">({pedidos[k].length})</span>
                </h3>
                <p className="text-xs text-text-muted">{PARA[k].nota}</p>
              </div>
              {pedidos[k].length ? (
                <ul className="grid gap-2">
                  {pedidos[k].slice(0, 8).map((x) => (
                    <li key={x.chave} className="rounded-md border border-surface-2 bg-surface p-3 text-sm">
                      <p className="font-semibold">{x.titulo}</p>
                      <p className="mt-1 text-text-muted">{x.texto}</p>
                    </li>
                  ))}
                  {pedidos[k].length > 8 && <li className="text-xs text-text-muted">e mais {pedidos[k].length - 8} na tabela de linhas e no detalhe abaixo.</li>}
                </ul>
              ) : (
                <p className="text-sm text-text-muted">Nenhum padrão recorrente para este responsável.</p>
              )}
            </div>
          ))}
        </div>
      </Secao>

      <Secao
        titulo={`Pontos críticos (${p.pontos.length})`}
        descricao="Pontos onde duas linhas ou mais tiveram problema em dois dias ou mais: o gargalo tende a ser o trecho (trânsito, obra, semáforo), não uma linha."
      >
        {p.pontos.length ? (
          <div className="overflow-x-auto rounded-md border border-surface-2 bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2/50 text-xs text-text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Ponto</th>
                  <th className="px-3 py-2 font-medium">Dias</th>
                  <th className="px-3 py-2 font-medium">Linhas</th>
                  <th className="px-3 py-2 font-medium">Eventos</th>
                  <th className="px-3 py-2 font-medium">Tipos</th>
                </tr>
              </thead>
              <tbody>
                {p.pontos.slice(0, 12).map((x) => (
                  <tr key={x.stopId} className="border-t border-surface-2">
                    <td className="px-3 py-2 font-semibold">{x.nomePonto}</td>
                    <td className="px-3 py-2">
                      <Faixa porDia={x.porDia} dias={r.dias} />
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-mono">{x.servicos.length}</span> <span className="text-text-muted">({x.servicos.join(", ")})</span>
                    </td>
                    <td className="px-3 py-2 font-mono">{x.eventos}</td>
                    <td className="px-3 py-2 text-text-muted">{x.tipos.map((t) => TIPO[t] ?? t).join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-text-muted">Nenhum ponto com várias linhas afetadas em mais de um dia.</p>
        )}
      </Secao>

      <details className="group grid gap-3">
        <summary className="cursor-pointer text-xl font-extrabold">Detalhe: mesmo tipo, linha e ponto ({r.recorrencias.length})</summary>
        <p className="mt-2 text-sm text-text-muted">O padrão mais fino: o mesmo problema, na mesma linha e no mesmo ponto, em 2 dias ou mais.</p>
        <div className="mt-3 overflow-x-auto rounded-md border border-surface-2">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-2/50">
              <tr>
                <th className="px-3 py-2">Linha</th>
                <th className="px-3 py-2">Tipo</th>
                <th className="px-3 py-2">Ponto</th>
                <th className="px-3 py-2">Dias</th>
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
      </details>
    </>
  );
}

export default function Pagina() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-6 py-4">
      <header className="grid gap-4 border-b border-surface-2 pb-4">
        <NavOperador atual="recorrencia" />
        <div className="grid gap-1">
          <h1 className="text-2xl font-extrabold">Problemas que se repetem</h1>
          <p className="text-sm text-text-muted">
            O que volta a acontecer dia após dia, por tipo, horário, linha e ponto, e a quem pedir cada ajuste.
          </p>
        </div>
      </header>
      <Suspense fallback={<p>Carregando relatório…</p>}>
        <Relatorio />
      </Suspense>
    </main>
  );
}
