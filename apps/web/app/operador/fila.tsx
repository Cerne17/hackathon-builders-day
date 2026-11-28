"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export type IncidenteFila = {
  id: string;
  trecho: string;
  janelaInicio: string;
  janelaFim: string;
  tipoPrincipal: string;
  servicos: string[];
  prioridade: number;
  status: "aberto" | "triado" | "decidido" | "descartado";
  idEventoRepresentativo: string | null;
  eventos: {
    idEvento: string;
    tipo: string;
    detectadoEm: string;
    idVeiculo: string | null;
    stopId: string | null;
    descricao: string;
    evidencia: string;
    confianca: number;
    modeloDetector: string;
  }[];
  triagem: {
    id: string;
    modeloTriagem: string;
    confiancaTriagem: number;
    recomendacao: "avisar" | "nao_avisar";
    textoSugerido: string | null;
    justificativa: string;
    decisao: { decisaoHumana: string; operador: string; decididoEm: string; textoFinal: string | null } | null;
  } | null;
  passos: Passo[];
  /** Line Monitor investigation (model A) behind the card (#57). */
  monitor: {
    runId: string;
    model: string;
    status: string;
    erro: string | null;
    parecer: { confirmado: boolean; confiancaAjustada: number; resumo: string; achados: string[]; causaProvavel: string | null } | null;
    passos: Passo[];
  } | null;
};

type Passo = { runId: string; stepIndex: number; kind: string; toolName: string | null; resumo: string };

const TIPO: Record<string, string> = {
  atraso: "Atraso",
  viagem_nao_saiu: "Viagem não saiu",
  desvio: "Desvio de traçado",
  comboio: "Comboio",
  buraco: "Buraco de intervalo",
  gps_mudo: "GPS mudo",
};
const STATUS: Record<IncidenteFila["status"], string> = {
  aberto: "Aguardando triagem",
  triado: "Aguardando decisão",
  decidido: "Decidido",
  descartado: "Descartado",
};
const DECISAO: Record<string, string> = { aceitou: "Aceitou", ajustou: "Ajustou o texto", rejeitou: "Rejeitou" };

const hora = (s: string) =>
  new Date(s).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const pct = (x: number) => `${Math.round(x * 100)}%`;
const campo = "w-full rounded-sm border border-surface-2 bg-ink px-3 py-2 text-sm text-text";

export function Fila({ incidentes }: { incidentes: IncidenteFila[] }) {
  const router = useRouter();
  const [selecionado, setSelecionado] = useState(incidentes[0]?.id);
  const [coordenando, setCoordenando] = useState(false);
  const [erroFila, setErroFila] = useState<string>();
  const atual = incidentes.find((i) => i.id === selecionado) ?? incidentes[0];

  async function coordenar() {
    setCoordenando(true);
    setErroFila(undefined);
    const r = await fetch("/api/operador/incidentes/coordenar", { method: "POST" }).catch(() => null);
    if (!r?.ok) setErroFila("Não foi possível agrupar os eventos. Tente novamente.");
    setCoordenando(false);
    router.refresh();
  }

  return (
    <div className="grid min-h-[60vh] grid-cols-[minmax(18rem,26rem)_1fr] gap-6">
      <section aria-label="Incidentes por prioridade" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-text-muted">{incidentes.length} incidentes, mais urgentes primeiro</p>
          <button
            type="button"
            onClick={coordenar}
            disabled={coordenando}
            className="rounded-md border border-surface-2 px-3 py-1.5 text-sm font-semibold disabled:opacity-60"
          >
            {coordenando ? "Agrupando…" : "Agrupar novos eventos"}
          </button>
        </div>
        {erroFila && (
          <p role="alert" className="text-sm text-alerta">
            {erroFila}
          </p>
        )}
        {incidentes.length === 0 && (
          <p className="rounded-md border border-surface-2 bg-surface p-4 text-sm text-text-muted">
            Nenhum incidente na fila. Rode o detector e agrupe os eventos.
          </p>
        )}
        <ol className="flex flex-col gap-2">
          {incidentes.map((i) => {
            const ativo = i.id === atual?.id;
            return (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => setSelecionado(i.id)}
                  aria-current={ativo}
                  className={`grid w-full gap-1 rounded-md border p-3 text-left ${
                    ativo ? "border-text bg-surface" : "border-surface-2 bg-surface/60"
                  } ${i.status === "decidido" || i.status === "descartado" ? "opacity-70" : ""}`}
                >
                  <span className="flex items-center justify-between gap-2 text-xs">
                    <span className="kicker text-verde">{TIPO[i.tipoPrincipal] ?? i.tipoPrincipal}</span>
                    <span className="font-mono text-text-muted">prioridade {i.prioridade.toFixed(1)}</span>
                  </span>
                  <span className="font-semibold">Linha {i.servicos.join(", ")}</span>
                  <span className="text-xs text-text-muted">
                    {hora(i.janelaInicio)}–{hora(i.janelaFim)} · {i.eventos.length} evento
                    {i.eventos.length === 1 ? "" : "s"} · {STATUS[i.status]}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
      {atual && <Cartao key={atual.id} incidente={atual} />}
    </div>
  );
}

function Cartao({ incidente: i }: { incidente: IncidenteFila }) {
  const router = useRouter();
  const t = i.triagem;
  const [texto, setTexto] = useState(t?.textoSugerido ?? "");
  const [motivo, setMotivo] = useState("");
  const [notificar, setNotificar] = useState(false);
  const [pendente, setPendente] = useState<string>();
  const [erro, setErro] = useState<string>();
  const [aviso, setAviso] = useState<string>();

  async function investigar() {
    if (!i.idEventoRepresentativo) return;
    setPendente("investigar");
    setErro(undefined);
    const r = await fetch(`/api/eventos/${encodeURIComponent(i.idEventoRepresentativo)}/investigar`, { method: "POST" }).catch(() => null);
    if (!r?.ok) setErro("Os agentes não concluíram a investigação. Tente novamente.");
    setPendente(undefined);
    router.refresh();
  }

  async function decidir(decisao: "aceitou" | "ajustou" | "rejeitou") {
    if (!t) return;
    setPendente(decisao);
    setErro(undefined);
    const r = await fetch(`/api/operador/incidentes/${i.id}/decisao`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        triagemId: t.id,
        decisao,
        textoFinal: decisao === "ajustou" ? texto : undefined,
        motivo: decisao === "rejeitou" ? motivo : undefined,
        notificarOperadora: notificar,
      }),
    }).catch(() => null);
    setPendente(undefined);
    if (!r?.ok) {
      const corpo = (await r?.json().catch(() => null)) as { erro?: string } | null;
      setErro(corpo?.erro ?? "Não foi possível registrar a decisão.");
      return;
    }
    setAviso(notificar ? "Decisão registrada. Operadora notificada (envio simulado)." : "Decisão registrada.");
    router.refresh();
  }

  const ferramentas = i.passos.filter((p) => p.kind === "tool_call");
  const ajustado = t?.textoSugerido !== texto && texto.trim().length > 0;

  return (
    <article className="flex flex-col gap-6 rounded-md border border-surface-2 bg-surface p-6">
      <header className="grid gap-1">
        <p className="kicker text-sm text-verde">{TIPO[i.tipoPrincipal] ?? i.tipoPrincipal}</p>
        <h2 className="text-2xl font-extrabold">Linha {i.servicos.join(", ")}</h2>
        <p className="text-sm text-text-muted">
          Trecho {i.trecho} · {hora(i.janelaInicio)}–{hora(i.janelaFim)} · {STATUS[i.status]}
        </p>
      </header>

      <section className="grid gap-2">
        <h3 className="text-sm font-bold">Evidência do detector</h3>
        <ul className="grid gap-2">
          {i.eventos.map((e) => (
            <li key={e.idEvento} className="rounded-sm border border-surface-2 p-3 text-sm">
              <p>{e.descricao}</p>
              <p className="mt-1 font-mono text-xs text-text-muted">{e.evidencia}</p>
              <p className="mt-1 text-xs text-text-muted">
                {e.idEvento} · {hora(e.detectadoEm)} · confiança {pct(e.confianca)} · {e.modeloDetector}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <Investigacao monitor={i.monitor} />

      {!t && (
        <section className="grid gap-3">
          <p className="text-sm">
            Ainda sem triagem. O Monitor da Linha investiga o evento mais confiável e a Triagem recomenda se avisa o
            passageiro.
          </p>
          <button
            type="button"
            onClick={investigar}
            disabled={!!pendente || !i.idEventoRepresentativo}
            className="btn-cta w-fit disabled:opacity-60"
          >
            {pendente === "investigar" ? "Agentes investigando…" : "Investigar com agentes"}
          </button>
        </section>
      )}

      {t && (
        <>
          <section className="grid gap-2">
            <h3 className="text-sm font-bold">Recomendação do Agente de Triagem</h3>
            <p className="text-lg font-semibold">
              {t.recomendacao === "avisar" ? "Avisar o passageiro" : "Não avisar"}{" "}
              <span className="font-mono text-sm font-normal text-text-muted">
                confiança {pct(t.confiancaTriagem)} · {t.modeloTriagem}
              </span>
            </p>
            <p className="text-sm">{t.justificativa}</p>
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-bold">Ferramentas usadas pela Triagem ({ferramentas.length})</h3>
            <Ferramentas passos={ferramentas} vazio="Sem passos registrados para esta triagem." />
          </section>

          {t.decisao ? (
            <section className="grid gap-1 rounded-sm border border-surface-2 p-3 text-sm">
              <p className="font-semibold">
                {DECISAO[t.decisao.decisaoHumana] ?? t.decisao.decisaoHumana} · {t.decisao.operador} ·{" "}
                {hora(t.decisao.decididoEm)}
              </p>
              {t.decisao.textoFinal && <p>Aviso: {t.decisao.textoFinal}</p>}
            </section>
          ) : (
            <section className="grid gap-4">
              <label className="grid gap-1.5 text-sm font-semibold">
                Texto para o passageiro
                <textarea
                  className={campo}
                  rows={3}
                  maxLength={400}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder="A IA não sugeriu texto. Escreva um, se for avisar."
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">
                Motivo, se rejeitar
                <input className={campo} value={motivo} maxLength={400} onChange={(e) => setMotivo(e.target.value)} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={notificar} onChange={(e) => setNotificar(e.target.checked)} />
                Notificar a operadora da linha (envio simulado)
              </label>
              <div className="flex flex-wrap gap-3">
                {ajustado ? (
                  <button type="button" onClick={() => decidir("ajustou")} disabled={!!pendente} className="btn-cta disabled:opacity-60">
                    {pendente === "ajustou" ? "Registrando…" : "Publicar texto ajustado"}
                  </button>
                ) : (
                  <button type="button" onClick={() => decidir("aceitou")} disabled={!!pendente} className="btn-cta disabled:opacity-60">
                    {pendente === "aceitou"
                      ? "Registrando…"
                      : t.recomendacao === "avisar"
                        ? "Aceitar e publicar aviso"
                        : "Aceitar: não avisar"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => decidir("rejeitou")}
                  disabled={!!pendente || motivo.trim().length < 3}
                  className="rounded-md border border-surface-2 px-4 py-2 font-semibold disabled:opacity-60"
                >
                  {pendente === "rejeitou" ? "Registrando…" : "Rejeitar"}
                </button>
              </div>
            </section>
          )}
        </>
      )}

      {erro && (
        <p role="alert" className="text-sm text-alerta">
          {erro}
        </p>
      )}
      {aviso && (
        <p role="status" className="text-sm">
          {aviso}
        </p>
      )}
    </article>
  );
}

function Ferramentas({ passos, vazio }: { passos: Passo[]; vazio: string }) {
  if (passos.length === 0) return <p className="text-sm text-text-muted">{vazio}</p>;
  return (
    <ol className="grid list-decimal gap-1 pl-5 text-sm">
      {passos.map((p) => (
        <li key={`${p.runId}-${p.stepIndex}`}>
          <details>
            <summary className="cursor-pointer">
              <span className="font-mono">{p.toolName}</span>
            </summary>
            <p className="mt-1 break-all font-mono text-xs text-text-muted">{p.resumo}</p>
          </details>
        </li>
      ))}
    </ol>
  );
}

/** The Line Monitor's own investigation (model A), kept apart from the triage (model B). */
function Investigacao({ monitor: m }: { monitor: IncidenteFila["monitor"] }) {
  if (!m) return null;
  const ferramentas = m.passos.filter((p) => p.kind === "tool_call");
  return (
    <section className="grid gap-3 rounded-sm border border-surface-2 p-4">
      <header className="grid gap-0.5">
        <h3 className="text-sm font-bold">Investigação do Agente Monitor da Linha</h3>
        <p className="font-mono text-xs text-text-muted">
          {m.model} · {m.status === "succeeded" ? "concluída" : m.status === "failed" ? "falhou" : m.status === "running" ? "em andamento" : m.status}
        </p>
      </header>
      {m.status === "failed" && (
        <p role="alert" className="text-sm text-alerta">
          Falha na investigação: {m.erro ?? "sem detalhe"}. A Triagem não roda sem o parecer; investigue de novo.
        </p>
      )}
      {m.parecer && (
        <div className="grid gap-2 text-sm">
          <p className="font-semibold">
            {m.parecer.confirmado ? "Evento confirmado pelos dados" : "Evento não confirmado pelos dados"}{" "}
            <span className="font-mono font-normal text-text-muted">confiança ajustada {pct(m.parecer.confiancaAjustada)}</span>
          </p>
          <p>{m.parecer.resumo}</p>
          {m.parecer.causaProvavel && <p className="text-text-muted">Causa provável: {m.parecer.causaProvavel}</p>}
          {m.parecer.achados.length > 0 && (
            <ul className="grid list-disc gap-1 pl-5">
              {m.parecer.achados.map((a, k) => (
                <li key={k}>{a}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="grid gap-1">
        <h4 className="text-xs font-bold">Ferramentas chamadas, em ordem ({ferramentas.length})</h4>
        <Ferramentas passos={ferramentas} vazio="Nenhuma ferramenta registrada." />
      </div>
    </section>
  );
}
