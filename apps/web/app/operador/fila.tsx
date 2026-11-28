"use client";


import { useRouter } from "next/navigation";
import { type ReactNode, useRef, useState } from "react";

export type IncidenteFila = {
  id: string;
  trecho: string;
  /** Stop name when `trecho` is a stop. */
  local: string | null;
  avisoAoVivo?: "vigente" | "retirado" | "expirado" | null;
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
const DECISAO: Record<string, string> = { aceitou: "Aceitou", ajustou: "Ajustou o texto", rejeitou: "Rejeitou" };

/**
 * What the operator has to do with each incident. The queue is split by this,
 * so the incidents that only need a click to decide come first.
 */
type Etapa = "decidir" | "investigar" | "resolvido";
const etapa = (i: IncidenteFila): Etapa =>
  i.status === "decidido" || i.status === "descartado" || i.triagem?.decisao
    ? "resolvido"
    : i.status === "triado" && i.triagem
      ? "decidir"
      : "investigar";

const ABAS: { id: Etapa | "todos"; rotulo: string; dica: string }[] = [
  { id: "decidir", rotulo: "Decidir", dica: "Os agentes já investigaram: falta a sua decisão" },
  { id: "investigar", rotulo: "Investigar", dica: "Ainda sem análise dos agentes" },
  { id: "resolvido", rotulo: "Resolvidos", dica: "Já decididos ou descartados" },
  { id: "todos", rotulo: "Todos", dica: "Todos os incidentes" },
];

const ETAPA_ROTULO: Record<Etapa, string> = { decidir: "Decidir", investigar: "Investigar", resolvido: "Resolvido" };

/** Priority as a level the operator can read at a glance; the raw score stays in the tooltip. */
function nivel(p: number) {
  // Scores run ~2–8 (packages/incidentes/src/prioridade.ts): a high-confidence
  // trip-not-run or service gap is ≥ 6, a single convoy or delay below 4.5.
  if (p >= 6) return { rotulo: "Alta", classe: "text-alerta" };
  if (p >= 4.5) return { rotulo: "Média", classe: "text-text" };
  return { rotulo: "Baixa", classe: "text-text-muted" };
}

const hora = (s: string) =>
  new Date(s).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
/** "10:40" or "10:14–10:19": no repeated time for one-minute windows. */
const janela = (i: IncidenteFila) => {
  const a = hora(i.janelaInicio);
  const b = hora(i.janelaFim);
  return a === b ? a : `${a}–${b}`;
};
const pct = (x: number) => `${Math.round(x * 100)}%`;
const decimal = (x: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/**
 * Passenger screen for this incident (#101), opened on the affected stop.
 * Both screens use the shared clock without a URL setting.
 */
function linkPassageiro(i: IncidenteFila) {
  const q = new URLSearchParams();
  const stopId = i.eventos.find((e) => e.stopId)?.stopId;
  if (stopId) q.set("ponto", stopId);
  return `/passageiro${q.size ? `?${q}` : ""}`;
}

const linhas = (i: IncidenteFila) =>`${i.servicos.length > 1 ? "Linhas" : "Linha"} ${i.servicos.join(", ")}`;
const campo = "w-full rounded-sm border border-surface-2 bg-ink px-3 py-2 text-sm text-text";
const rotuloSecao = "text-xs font-bold uppercase tracking-wide text-text-muted";

type Concordancia = { taxa: number | null; total: number; aceitou: number; ajustou: number; rejeitou: number };

export function Fila({
  contextoId,
  incidentes,
  concordancia,
  lateral,
}: {
  contextoId: string;
  incidentes: IncidenteFila[];
  concordancia: Concordancia;
  lateral?: ReactNode;
}) {
  const router = useRouter();
  const contagem = { decidir: 0, investigar: 0, resolvido: 0, todos: incidentes.length };
  for (const i of incidentes) contagem[etapa(i)]++;
  const [aba, setAba] = useState<Etapa | "todos">(
    contagem.decidir ? "decidir" : contagem.investigar ? "investigar" : "todos",
  );
  const visiveis = aba === "todos" ? incidentes : incidentes.filter((i) => etapa(i) === aba);
  const [selecionado, setSelecionado] = useState(visiveis[0]?.id);
  const [coordenando, setCoordenando] = useState(false);
  const [erroFila, setErroFila] = useState<string>();
  const atual = incidentes.find((i) => i.id === selecionado) ?? visiveis[0];

  function trocarAba(nova: Etapa | "todos") {
    setAba(nova);
    const lista = nova === "todos" ? incidentes : incidentes.filter((i) => etapa(i) === nova);
    setSelecionado(lista[0]?.id);
  }

  /** After a decision or an investigation, move on to the next incident of the same tab. */
  function proximo() {
    const k = visiveis.findIndex((i) => i.id === atual?.id);
    const seguinte = visiveis[k + 1] ?? visiveis[k - 1];
    if (seguinte) setSelecionado(seguinte.id);
  }

  async function coordenar() {
    setCoordenando(true);
    setErroFila(undefined);
    const r = await fetch("/api/operador/incidentes/coordenar", { method: "POST", headers: { "x-contexto-operacao": contextoId } }).catch(() => null);
    if (!r?.ok) setErroFila("Não foi possível buscar novos eventos. Tente novamente.");
    setCoordenando(false);
    router.refresh();
  }

  return (
    <div className="grid gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(20rem,24rem)_1fr] lg:grid-rows-[minmax(0,1fr)]">
      <section aria-label="Fila de incidentes" className="flex flex-col gap-3 lg:min-h-0 lg:overflow-y-auto lg:pr-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold">Fila</h2>
          <button
            type="button"
            onClick={coordenar}
            disabled={coordenando}
            title="Agrupa os eventos que o detector encontrou desde a última busca em incidentes"
            className="rounded-md border border-surface-2 bg-surface px-3 py-1.5 text-sm font-semibold disabled:opacity-60"
          >
            {coordenando ? "Buscando…" : "Buscar novos eventos"}
          </button>
        </div>

        <div role="tablist" aria-label="Filtrar incidentes" className="grid grid-cols-4 gap-1 rounded-md bg-surface-2/60 p-1">
          {ABAS.map((a) => (
            <button
              key={a.id}
              type="button"
              role="tab"
              aria-selected={aba === a.id}
              title={a.dica}
              onClick={() => trocarAba(a.id)}
              className="rounded-sm px-2 py-1.5 text-xs font-semibold text-text-muted aria-selected:bg-surface aria-selected:text-text"
            >
              {a.rotulo}
              <span className="ml-1 font-mono">{contagem[a.id]}</span>
            </button>
          ))}
        </div>

        <p
          className="text-xs text-text-muted"
          title={`${concordancia.aceitou} aceitas · ${concordancia.ajustou} ajustadas · ${concordancia.rejeitou} rejeitadas`}
        >
          Concordância IA × humano:{" "}
          <b className="font-mono text-text">
            {concordancia.taxa === null ? "sem decisões ainda" : `${Math.round(concordancia.taxa * 100)}% em ${concordancia.total} decisões`}
          </b>
        </p>

        {erroFila && (
          <p role="alert" className="text-sm text-alerta">
            {erroFila}
          </p>
        )}
        {visiveis.length === 0 && (
          <p className="rounded-md border border-surface-2 bg-surface p-4 text-sm text-text-muted">
            {incidentes.length === 0
              ? "Nenhum incidente até este horário. Avance o relógio ou busque novos eventos."
              : "Nada nesta aba agora."}
          </p>
        )}

        <ol className="flex flex-col gap-1.5">
          {visiveis.map((i) => {
            const ativo = i.id === atual?.id;
            const n = nivel(i.prioridade);
            const e = etapa(i);
            return (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => setSelecionado(i.id)}
                  aria-current={ativo}
                  className={`grid w-full gap-0.5 rounded-md border px-3 py-2 text-left ${
                    ativo ? "border-verde bg-surface" : "border-surface-2 bg-surface/70 hover:bg-surface"
                  } ${e === "resolvido" ? "opacity-70" : ""}`}
                >
                  <span className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-bold ${n.classe}`} title={`Prioridade ${decimal(i.prioridade)}`}>
                      {n.rotulo}
                    </span>
                    <span className="font-mono text-text-muted">{janela(i)}</span>
                  </span>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{linhas(i)}</span>
                    {aba === "todos" && <span className="text-xs text-text-muted">{ETAPA_ROTULO[e]}</span>}
                  </span>
                  <span className="truncate text-xs text-text-muted">
                    {TIPO[i.tipoPrincipal] ?? i.tipoPrincipal}
                    {i.local && ` · ${i.local}`}
                    {i.eventos.length > 1 && ` · ${i.eventos.length} eventos`}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {lateral}
      </section>

      <div className="lg:min-h-0 lg:overflow-y-auto">
        {atual ? (
          <Cartao contextoId={contextoId} key={atual.id} incidente={atual} onConcluido={proximo} />
        ) : (
          <p className="rounded-md border border-surface-2 bg-surface p-6 text-sm text-text-muted">
            Selecione um incidente na fila.
          </p>
        )}
      </div>
    </div>
  );
}

function Cartao({ incidente: i, onConcluido, contextoId }: { contextoId: string; incidente: IncidenteFila; onConcluido: () => void }) {
  const router = useRouter();
  const t = i.triagem;
  const [texto, setTexto] = useState(t?.textoSugerido ?? "");
  const [avisarMesmoAssim, setAvisarMesmoAssim] = useState(false);
  const [rejeitando, setRejeitando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [notificar, setNotificar] = useState(false);
  const [pendente, setPendente] = useState<string>();
  const enviando = useRef(false);
  const [erro, setErro] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const e = etapa(i);
  const n = nivel(i.prioridade);

  async function retirarAviso() {
    setPendente("retirar");
    setErro(undefined);
    try {
      const r = await fetch(`/api/operador/incidentes/${i.id}/decisao`, {
        method: "DELETE", headers: { "x-contexto-operacao": contextoId },
      });
      if (!r.ok) throw new Error("Não foi possível retirar o aviso.");
      router.refresh();
    } catch {
      setErro("Não foi possível retirar o aviso.");
    } finally {
      setPendente(undefined);
    }
  }

  async function investigar() {
    if (!i.idEventoRepresentativo) return;
    setPendente("investigar");
    setErro(undefined);
    const r = await fetch(`/api/eventos/${encodeURIComponent(i.idEventoRepresentativo)}/investigar`, { method: "POST", headers: { "x-contexto-operacao": contextoId } }).catch(() => null);
    setPendente(undefined);
    if (!r?.ok) return setErro("Os agentes não concluíram a investigação. Tente novamente.");
    router.refresh();
  }

  async function decidir(decisao: "aceitou" | "ajustou" | "rejeitou") {
    // `pendente` only disables the buttons after a re-render; a double click
    // fires both handlers before that, so lock synchronously too.
    if (!t || enviando.current) return;
    enviando.current = true;
    setPendente(decisao);
    setErro(undefined);
    const r = await fetch(`/api/operador/incidentes/${i.id}/decisao`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...{ "x-contexto-operacao": contextoId } },
      body: JSON.stringify({
        triagemId: t.id,
        decisao,
        textoFinal: decisao === "ajustou" ? texto : undefined,
        motivo: decisao === "rejeitou" ? motivo : undefined,
        notificarOperadora: notificar,
      }),
    }).catch(() => null);
    enviando.current = false;
    setPendente(undefined);
    if (!r?.ok) {
      const corpo = (await r?.json().catch(() => null)) as { erro?: string } | null;
      setErro(corpo?.erro ?? "Não foi possível registrar a decisão.");
      return;
    }
    setAviso(notificar ? "Decisão registrada. Operadora notificada (envio simulado)." : "Decisão registrada.");
    router.refresh();
    onConcluido();
  }

  const avisar = t?.recomendacao === "avisar";
  const editado = texto.trim().length > 0 && texto !== (t?.textoSugerido ?? "");
  const mostraTexto = avisar || avisarMesmoAssim;

  return (
    <article className="flex flex-col gap-5 rounded-md border border-surface-2 bg-surface p-6">
      <header className="grid gap-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="font-bold">{TIPO[i.tipoPrincipal] ?? i.tipoPrincipal}</span>
          <span className={`font-bold ${n.classe}`} title={`Prioridade ${decimal(i.prioridade)}`}>
            Prioridade {n.rotulo.toLowerCase()}
          </span>
          <span className="rounded-pill border border-surface-2 px-2 py-0.5 text-xs font-semibold">{ETAPA_ROTULO[e]}</span>
        </p>
        <h2 className="text-2xl font-extrabold">{linhas(i)}</h2>
        <p className="text-sm text-text-muted">
          {i.local && `Ponto ${i.local} · `}
          {janela(i)} · {i.eventos.length === 1 ? "1 evento" : `${i.eventos.length} eventos`}
        </p>
      </header>

      {/* 1. What the operator has to do now. */}
      {e === "investigar" && (
        <section className="grid gap-3 rounded-md border-2 border-verde p-4">
          <p className={rotuloSecao}>Próximo passo</p>
          <p className="text-sm">
            Os agentes ainda não analisaram este incidente. O Monitor da Linha confere os dados do GPS e a Triagem recomenda se
            vale avisar o passageiro. Leva cerca de 30 segundos.
          </p>
          <button
            type="button"
            onClick={investigar}
            disabled={!!pendente || !i.idEventoRepresentativo}
            className="btn-cta w-fit disabled:opacity-60"
          >
            {pendente === "investigar" ? "Agentes investigando…" : "Investigar com agentes"}
          </button>
          {i.monitor?.status === "failed" && (
            <p role="alert" className="text-sm text-alerta" title={i.monitor.erro ?? undefined}>
              A última investigação não terminou: os agentes não devolveram uma resposta válida. Tente de novo.
            </p>
          )}
        </section>
      )}

      {e === "decidir" && t && (
        <section className="grid gap-4 rounded-md border-2 border-verde p-4">
          <div className="grid gap-1">
            <p className={rotuloSecao}>A IA recomenda</p>
            <p className="text-xl font-extrabold">
              {avisar ? "Avisar os passageiros" : "Não avisar os passageiros"}{" "}
              <span className="text-sm font-semibold text-text-muted">confiança {pct(t.confiancaTriagem)}</span>
            </p>
            <p className="text-sm">{t.justificativa}</p>
          </div>

          {mostraTexto && (
            <label className="grid gap-1.5 text-sm font-semibold">
              Aviso que o passageiro vai ver
              <textarea
                className={campo}
                rows={3}
                maxLength={400}
                value={texto}
                onChange={(ev) => setTexto(ev.target.value)}
                placeholder="Escreva o aviso para o passageiro."
              />
              <span className="text-xs font-normal text-text-muted">
                {texto.trim().length < 10
                  ? "Escreva o aviso (pelo menos 10 caracteres)."
                  : editado
                    ? "Você editou o texto: ele será registrado como ajuste."
                    : "Pode editar antes de publicar."}
              </span>
            </label>
          )}

          {rejeitando ? (
            <div className="grid gap-2">
              <label className="grid gap-1.5 text-sm font-semibold">
                Por que a recomendação está errada?
                <input
                  className={campo}
                  value={motivo}
                  maxLength={400}
                  autoFocus
                  onChange={(ev) => setMotivo(ev.target.value)}
                  placeholder="Ex.: o GPS do veículo está com problema, não é um buraco real"
                />
              </label>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => decidir("rejeitou")}
                  disabled={!!pendente || motivo.trim().length < 3}
                  className="btn-cta disabled:opacity-60"
                >
                  {pendente === "rejeitou" ? "Registrando…" : "Confirmar rejeição"}
                </button>
                <button type="button" onClick={() => setRejeitando(false)} className="px-2 text-sm font-semibold text-text-muted underline">
                  Cancelar
                </button>
              </div>
              <p className="text-xs text-text-muted">Rejeitar não publica nada para o passageiro.</p>
            </div>
          ) : (
            <div className="grid gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={notificar} onChange={(ev) => setNotificar(ev.target.checked)} />
                Notificar também a operadora da linha (envio simulado)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                {mostraTexto ? (
                  <button
                    type="button"
                    onClick={() => decidir(editado || !avisar ? "ajustou" : "aceitou")}
                    disabled={!!pendente || texto.trim().length < 10}
                    className="btn-cta disabled:opacity-60"
                  >
                    {pendente ? "Registrando…" : editado || !avisar ? "Publicar aviso editado" : "Publicar aviso"}
                  </button>
                ) : (
                  <button type="button" onClick={() => decidir("aceitou")} disabled={!!pendente} className="btn-cta disabled:opacity-60">
                    {pendente === "aceitou" ? "Registrando…" : "Concordo: não avisar"}
                  </button>
                )}
                {!avisar && avisarMesmoAssim && (
                  <button
                    type="button"
                    onClick={() => setAvisarMesmoAssim(false)}
                    className="px-2 text-sm font-semibold text-text-muted underline"
                  >
                    Voltar: não avisar
                  </button>
                )}
                {!avisar && !avisarMesmoAssim && (
                  <button
                    type="button"
                    onClick={() => setAvisarMesmoAssim(true)}
                    className="rounded-md border border-surface-2 px-4 py-2 text-sm font-semibold"
                  >
                    Avisar mesmo assim
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRejeitando(true)}
                  disabled={!!pendente}
                  className="rounded-md border border-surface-2 px-4 py-2 text-sm font-semibold disabled:opacity-60"
                >
                  Rejeitar recomendação
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {e === "resolvido" && (
        <section className="grid gap-1 rounded-md border border-surface-2 p-4 text-sm">
          <p className={rotuloSecao}>Decisão registrada</p>
          {t?.decisao ? (
            <>
              <p className="font-semibold">
                {DECISAO[t.decisao.decisaoHumana] ?? t.decisao.decisaoHumana} · {t.decisao.operador} · {hora(t.decisao.decididoEm)}
              </p>
              <p>{i.avisoAoVivo === "retirado" ? "Aviso retirado."
                : i.avisoAoVivo === "expirado" ? "Aviso expirado."
                : t.decisao.textoFinal ? <>Aviso publicado: “{t.decisao.textoFinal}”</> : "Nenhum aviso publicado."}</p>
              {i.avisoAoVivo === "vigente" && (
                <button type="button" disabled={!!pendente} onClick={retirarAviso}
                  className="w-fit rounded-sm border border-surface-2 px-3 py-2 font-semibold text-text disabled:opacity-50">
                  {pendente ? "Retirando…" : "Retirar aviso"}
                </button>
              )}
              {t.decisao.textoFinal && i.avisoAoVivo !== "retirado" && i.avisoAoVivo !== "expirado" && (
                <a
                  href={linkPassageiro(i)}
                  target="_blank"
                  rel="noopener"
                  className="w-fit font-semibold text-verde underline"
                >
                  Ver o aviso como passageiro
                </a>
              )}
            </>
          ) : (
            <p>Incidente descartado.</p>
          )}
        </section>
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

      {/* 2. What happened, in plain words; raw evidence on demand. */}
      <section className="grid gap-2">
        <h3 className={rotuloSecao}>O que o detector viu</h3>
        <ul className="grid gap-2">
          {i.eventos.map((ev) => (
            <li key={ev.idEvento} className="grid gap-1 rounded-sm border border-surface-2 p-3 text-sm">
              <p>{ev.descricao}</p>
              <p className="text-xs text-text-muted">
                {hora(ev.detectadoEm)} · confiança {pct(ev.confianca)}
                {ev.idVeiculo && ` · veículo ${ev.idVeiculo}`}
              </p>
              <details className="text-xs">
                <summary className="cursor-pointer font-semibold text-text-muted">Dados técnicos</summary>
                <p className="mt-1 break-words font-mono text-text-muted">{ev.evidencia}</p>
                <p className="mt-1 font-mono text-text-muted">
                  {ev.idEvento} · {ev.modeloDetector}
                </p>
              </details>
            </li>
          ))}
        </ul>
      </section>

      {/* 3. How the agents got there (audit trail). */}
      <Investigacao monitor={i.monitor} />
      {t && (
        <section className="grid gap-2">
          <h3 className={rotuloSecao}>Análise da Triagem</h3>
          <p className="text-xs text-text-muted">{t.modeloTriagem}</p>
          <Ferramentas passos={i.passos.filter((p) => p.kind === "tool_call")} vazio="Sem passos registrados para esta triagem." />
        </section>
      )}
    </article>
  );
}

function Ferramentas({ passos, vazio }: { passos: Passo[]; vazio: string }) {
  if (passos.length === 0) return <p className="text-sm text-text-muted">{vazio}</p>;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">Ver as {passos.length} consultas feitas, em ordem</summary>
      <ol className="mt-2 grid list-decimal gap-1 pl-5">
        {passos.map((p) => (
          <li key={`${p.runId}-${p.stepIndex}`}>
            <span className="font-mono">{p.toolName}</span>
            <p className="break-all font-mono text-xs text-text-muted">{p.resumo}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** The Line Monitor's own investigation (model A), kept apart from the triage (model B). */
function Investigacao({ monitor: m }: { monitor: IncidenteFila["monitor"] }) {
  if (!m) return null;
  return (
    <section className="grid gap-2">
      <h3 className={rotuloSecao}>Investigação do Monitor da Linha</h3>
      <p className="text-xs text-text-muted">
        {m.model} · {m.status === "succeeded" ? "concluída" : m.status === "failed" ? "falhou" : m.status === "running" ? "em andamento" : m.status}
      </p>
      {m.parecer && (
        <div className="grid gap-2 text-sm">
          <p className="font-semibold">
            {m.parecer.confirmado ? "Os dados confirmam o evento" : "Os dados não confirmam o evento"}{" "}
            <span className="font-normal text-text-muted">confiança {pct(m.parecer.confiancaAjustada)}</span>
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
      <Ferramentas passos={m.passos.filter((p) => p.kind === "tool_call")} vazio="Nenhuma consulta registrada." />
    </section>
  );
}
