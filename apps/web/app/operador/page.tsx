import { createDb, gtfsStops, inArray } from "@repo/db";
import { type EstadoAgente, agentesPorLinha, eventoRepresentativo, localDoTrecho, VIGENCIA_AVISO_AO_VIVO_MS } from "@repo/incidentes";
import { chaveContexto } from "@repo/shared";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { NavOperador } from "@/components/nav-operador";
import { RelogioOperador } from "@/components/relogio-operador";
import { painelDoOperador } from "@/lib/operador";
import { contextoDaConsulta } from "@/lib/relogio";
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
  const contexto = await contextoDaConsulta(db);
  const [{ cartoes, concordancia }, relatosAgrupados] = await Promise.all([
    painelDoOperador(db, contexto),
    relatosParaOperador(db, contexto),
  ]);
  // `trecho` is a stop_id (or a shape_id when the event has no stop): show the stop's name.
  const trechos = [...new Set(cartoes.map((c) => localDoTrecho(c.trecho)))];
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
    trecho: localDoTrecho(c.trecho),
    local: nomes.get(localDoTrecho(c.trecho)) ?? null,
    avisoAoVivo: contexto.fonte === "ao_vivo" && c.triagem?.decisao?.textoFinal &&
      c.eventos.some((e) => e.idEvento === c.triagem?.idEvento && e.gtfsVersao === contexto.gtfsVersao)
      ? c.eventos.some((e) => e.idEvento === c.triagem?.idEvento && e.avisoRetiradoEm)
        ? "retirado"
        : contexto.instante >= c.triagem.decisao.decididoEm.getTime() + VIGENCIA_AVISO_AO_VIVO_MS ? "expirado" : "vigente"
      : null,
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
          <NavOperador atual="incidentes" />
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
        key={chaveContexto(contexto)} contextoId={chaveContexto(contexto)}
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
