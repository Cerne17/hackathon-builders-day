import { createDb } from "@repo/db";
import { eventoRepresentativo } from "@repo/incidentes";
import { headers } from "next/headers";
import Link from "next/link";
import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { RelogioOperador } from "@/components/relogio-operador";
import { painelDoOperador } from "@/lib/operador";
import { instanteDaConsulta } from "@/lib/passageiro";
import { exigirPapel } from "@/lib/sessao";
import { Sair } from "../conta/sair";
import { Fila, type IncidenteFila } from "./fila";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

async function Painel() {
  await connection();
  const acesso = await exigirPapel("operador", await headers());
  if (!acesso.autorizado) {
    if (acesso.status === 401) redirect("/entrar");
    forbidden();
  }

  const db = createDb();
  const { cartoes, concordancia } = await painelDoOperador(db, await instanteDaConsulta(db));
  // Plain JSON for the client component: dates as ISO strings.
  const incidentes: IncidenteFila[] = cartoes.map((c) => ({
    id: c.id,
    trecho: c.trecho,
    janelaInicio: c.janelaInicio.toISOString(),
    janelaFim: c.janelaFim.toISOString(),
    tipoPrincipal: c.tipoPrincipal,
    servicos: c.servicos,
    prioridade: c.prioridade,
    status: c.status,
    idEventoRepresentativo: c.eventos.length ? eventoRepresentativo(c.eventos).idEvento : null,
    eventos: c.eventos.map((e) => ({
      idEvento: e.idEvento,
      tipo: e.tipo,
      detectadoEm: e.detectadoEm.toISOString(),
      idVeiculo: e.idVeiculo,
      stopId: e.stopId,
      descricao: e.descricao,
      evidencia: e.evidencia,
      confianca: e.confianca,
      modeloDetector: e.modeloDetector,
    })),
    triagem: c.triagem && {
      id: c.triagem.id,
      modeloTriagem: c.triagem.modeloTriagem,
      confiancaTriagem: c.triagem.confiancaTriagem,
      recomendacao: c.triagem.recomendacao,
      textoSugerido: c.triagem.textoSugerido,
      justificativa: c.triagem.justificativa,
      decisao: c.triagem.decisao && {
        decisaoHumana: c.triagem.decisao.decisaoHumana,
        operador: c.triagem.decisao.operador,
        decididoEm: iso(c.triagem.decisao.decididoEm)!,
        textoFinal: c.triagem.decisao.textoFinal,
      },
    },
    passos: c.passos,
    monitor: c.monitor,
  }));

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-6 border-b border-surface-2 pb-6">
        <div className="grid gap-2">
          <p className="kicker text-sm text-verde">SMTR / CCO</p>
          <h1 className="text-3xl font-extrabold">Fila de incidentes</h1>
          <Link href="/operador/mapa" className="w-fit text-sm font-semibold text-verde underline">
            Mapa da operação
          </Link>
        </div>
        <dl className="flex gap-8 text-sm">
          <div>
            <dt className="text-text-muted">Concordância IA × humano</dt>
            <dd className="font-mono text-2xl font-medium">
              {concordancia.taxa === null ? "—" : `${Math.round(concordancia.taxa * 100)}%`}
            </dd>
            <dd className="text-xs text-text-muted">
              {concordancia.total} decisões · {concordancia.aceitou} aceitas · {concordancia.ajustou} ajustadas ·{" "}
              {concordancia.rejeitou} rejeitadas
            </dd>
          </div>
          <div>
            <dt className="text-text-muted">Operador</dt>
            <dd className="font-semibold">{acesso.usuario.name}</dd>
            <dd>
              <Sair />
            </dd>
          </div>
        </dl>
      </header>
      <RelogioOperador atualizarPagina />
      <Fila incidentes={incidentes} />
    </>
  );
}

export default function Operador() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-8 py-8">
      <Link href="/" className="w-fit text-sm font-semibold text-verde underline">
        Início
      </Link>
      <Suspense fallback={<p>Carregando painel…</p>}>
        <Painel />
      </Suspense>
    </main>
  );
}
