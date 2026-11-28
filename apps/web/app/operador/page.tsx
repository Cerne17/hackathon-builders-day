import { createDb, gtfsStops, inArray } from "@repo/db";
import { type EstadoAgente, agentesPorLinha, eventoRepresentativo } from "@repo/incidentes";
import { headers } from "next/headers";
import Link from "next/link";
import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { RelogioOperador } from "@/components/relogio-operador";
import { painelDoOperador } from "@/lib/operador";
import { instanteDaConsulta } from "@/lib/passageiro";
import { relatosParaOperador } from "@/lib/relatos-operador";
import { exigirPapel } from "@/lib/sessao";
import { Sair } from "../conta/sair";
import { Fila, type IncidenteFila } from "./fila";
import { RelatosPassageiros } from "./relatos";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

async function Painel() {
  await connection();
  const acesso = await exigirPapel("operador", await headers());
  if (!acesso.autorizado) {
    if (acesso.status === 401) redirect("/entrar");
    forbidden();
  }

  const db = createDb();
  const T = await instanteDaConsulta(db);
  const [{ cartoes, concordancia }, relatosAgrupados] = await Promise.all([
    painelDoOperador(db, T),
    relatosParaOperador(db, T),
  ]);
  // `trecho` is a stop_id (or a shape_id when the event has no stop): show the stop's name.
  const trechos = [...new Set(cartoes.map((c) => c.trecho))];
  const nomes = new Map(
    trechos.length
      ? (await db.select({ id: gtfsStops.stopId, nome: gtfsStops.stopName }).from(gtfsStops).where(inArray(gtfsStops.stopId, trechos))).map(
          (s) => [s.id, s.nome.split(" :: ")[0]],
        )
      : [],
  );
  // Plain JSON for the client component: dates as ISO strings.
  const incidentes: IncidenteFila[] = cartoes.map((c) => ({
    id: c.id,
    trecho: c.trecho,
    local: nomes.get(c.trecho) ?? null,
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

  const agentes = agentesPorLinha(
    cartoes.map((c) => ({
      servicos: c.servicos,
      status: c.status,
      prioridade: c.prioridade,
      ultimoRun: (c.monitor?.status as "running" | "waiting_human" | "succeeded" | "failed" | undefined) ?? null,
      temTriagem: !!c.triagem,
      decidido: !!c.triagem?.decisao,
    })),
  );

  return (
    <>
      <header className="grid gap-3 border-b border-surface-2 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/" className="text-sm font-semibold text-text-muted" title="Início">
              SMTR · CCO
            </Link>
            <nav aria-label="Telas do operador" className="flex gap-1 rounded-md bg-surface-2/60 p-1 text-sm font-semibold">
              <span aria-current="page" className="rounded-sm bg-surface px-3 py-1.5">
                Incidentes
              </span>
              <Link href="/operador/mapa" className="rounded-sm px-3 py-1.5 text-text-muted hover:text-text">
                Mapa
              </Link>
              <Link href="/operador/recorrencia" className="rounded-sm px-3 py-1.5 text-text-muted hover:text-text">
                Recorrência
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="font-semibold">{acesso.usuario.name}</span>
            {acesso.modoDev ? (
              <a href="/api/operador/modo-dev?sair=1" className="text-xs font-semibold text-verde underline">
                Sair do modo dev
              </a>
            ) : (
              <Sair />
            )}
          </div>
        </div>
        <RelogioOperador atualizarPagina compacto />
      </header>
      <Fila
        incidentes={incidentes}
        concordancia={concordancia}
        lateral={
          <>
            <RelatosPassageiros grupos={relatosAgrupados} />
            <AgentesAtivos agentes={agentes} />
          </>
        }
      />
    </>
  );
}

export default function Operador() {
  return (
    <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-6 py-4 lg:max-h-dvh lg:overflow-hidden">
      <Suspense fallback={<p>Carregando painel…</p>}>
        <Painel />
      </Suspense>
    </main>
  );
}

const ESTADO: Record<EstadoAgente, string> = {
  investigando: "Investigando",
  aguardando_humano: "Aguardando operador",
  falhou: "Investigação falhou",
  aguardando_investigacao: "Aguardando investigação",
  concluido: "Concluído",
};

/** "Agentes de linha ativos agora" (fluxo 2, #61): lines with an open incident and their agents' state. Collapsed: the queue already shows the same incidents. */
function AgentesAtivos({ agentes }: { agentes: ReturnType<typeof agentesPorLinha> }) {
  return (
    <details aria-label="Agentes de linha ativos agora" className="rounded-md border border-surface-2 bg-surface p-3 text-sm">
      <summary className="cursor-pointer font-bold">Agentes por linha ({agentes.length})</summary>
      {agentes.length === 0 ? (
        <p className="mt-2 text-text-muted">Nenhuma linha com incidente aberto neste horário.</p>
      ) : (
        <ul className="mt-2 grid gap-1">
          {agentes.map((a) => (
            <li key={a.servico} className="flex justify-between gap-2">
              <span className="font-semibold">{a.servico}</span>
              <span className={a.estado === "falhou" ? "text-alerta" : "text-text-muted"}>
                {ESTADO[a.estado]}
                {a.incidentes > 1 ? ` · ${a.incidentes}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
