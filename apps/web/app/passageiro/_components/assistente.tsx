"use client";

import type { AlertaApi, RotaApi } from "@repo/shared";
import { useState, useSyncExternalStore } from "react";
import type { Lugar } from "../_lib/api";
import { instantePessoal } from "../_lib/relogio-pessoal";
import { criarReconhecimento } from "../_lib/voz";
import { IcMic, IcSeta } from "./icones";
import { Ouvir } from "./ouvir";

/** Answer of POST /api/agente/trajeto (#23). */
type RespostaAgente = {
  instante: string;
  runId: string;
  modelo: string;
  resposta: string;
  escolha: "mais_rapida" | "menos_baldeacoes" | "nenhuma";
  destino: { stopId: string; nome: string } | null;
  precisaEsclarecer: string | null;
  rota: RotaApi | null;
  alertas: AlertaApi[];
  conferencia: { rotaEncontrada: boolean; chegadaPrevista: string | null; cabeNoHorario: boolean | null; problemas: string[] };
  opcoes: { usar: string; nome: string; nomes: string[]; lat: number; lon: number }[];
  passos: { kind: string; toolName?: string | null }[];
};

const semInscricao = () => () => {};
const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** "até 11h", "antes das 10:45", "até as 11h30" → "11:00", "10:45", "11:30". */
export function prazoDoTexto(texto: string): string | undefined {
  const m = texto.match(/(?:até|antes d[ae]s?)\s*(?:as|às)?\s*(\d{1,2})\s*(?:h|:)\s*(\d{2})?/i);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : undefined;
}

/**
 * Natural-language trip request (#60): the passenger types or says where they
 * want to go ("quero chegar no Maracanã até 11h") and the trip agent (#23)
 * finds the destination, plans and checks the deadline. A clarifying question
 * shows its options as buttons; the agent's route opens the arriving screen.
 */
export function Assistente({
  origem,
  onRota,
  onDestino,
}: {
  origem: Lugar;
  onRota: (r: { rota: RotaApi; destino: Lugar; alertas: AlertaApi[]; instante: string }) => void;
  /** The agent found the destination but recommended no route (e.g. deadline missed): open the normal options. */
  onDestino: (l: Lugar) => void;
}) {
  const [texto, setTexto] = useState("");
  const [pendente, setPendente] = useState(false);
  const [ouvindo, setOuvindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [r, setR] = useState<RespostaAgente | null>(null);
  /** Coordinates of every candidate the agent offered, to place a picked destination on the map. */
  const [vistos, setVistos] = useState<Map<string, { lat: number; lon: number }>>(new Map());
  const temMic = useSyncExternalStore(semInscricao, () => criarReconhecimento() !== null, () => false);

  async function perguntar(pergunta: string, destino?: string) {
    if (pergunta.trim().length < 3) return;
    setPendente(true);
    setErro(null);
    const resp = await fetch("/api/agente/trajeto", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pergunta,
        origem: origem.stopId ?? `${origem.lat},${origem.lon}`,
        chegarAte: prazoDoTexto(pergunta),
        destino,
        // Same instant the screen shows (#83); undefined in shared-clock mode.
        t: (() => {
          const t = instantePessoal();
          return t === null ? undefined : new Date(t).toISOString();
        })(),
      }),
    }).catch(() => null);
    const corpo = (await resp?.json().catch(() => null)) as (RespostaAgente & { erro?: string }) | null;
    setPendente(false);
    if (!resp?.ok || !corpo) return setErro(corpo?.erro ?? "O assistente não respondeu. Tente de novo ou use a busca por ponto.");
    setR(corpo);
    if (corpo.opcoes.length) setVistos((m) => new Map([...m, ...corpo.opcoes.map((o) => [o.usar, { lat: o.lat, lon: o.lon }] as const)]));
  }

  function falarPedido() {
    const rec = criarReconhecimento();
    if (!rec) return;
    setOuvindo(true);
    rec.onresult = (e) => {
      const dito = e.results[0][0].transcript;
      setTexto(dito);
      void perguntar(dito);
    };
    rec.onend = rec.onerror = () => setOuvindo(false);
    rec.start();
  }

  const seguir = () => {
    if (!r?.rota) return;
    const ultima = [...r.rota.pernas].reverse().find((p) => p.tipo === "onibus");
    const fim = ultima?.tipo === "onibus" ? ultima.paradas.at(-1)! : null;
    const destino: Lugar = fim
      ? { nome: r.destino?.nome ?? fim.nome, lat: fim.lat, lon: fim.lon, stopId: r.destino?.stopId ?? fim.stopId }
      : { nome: r.destino?.nome ?? "Destino", lat: origem.lat, lon: origem.lon };
    onRota({ rota: r.rota, destino, alertas: r.alertas, instante: r.instante });
  };

  const ferramentas = r ? [...new Set(r.passos.filter((p) => p.kind === "tool_call" && p.toolName).map((p) => p.toolName!))] : [];

  return (
    <section aria-label="Assistente de trajeto" className="grid gap-2.5 rounded-lg border border-surface-2 bg-surface p-3">
      <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-text-muted">Ou peça ao assistente</span>
      <form
        className="flex items-center gap-2 rounded-[14px] bg-ink px-3 py-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          void perguntar(texto);
        }}
      >
        <label htmlFor="pedido" className="sr-only">
          Pedido em linguagem natural
        </label>
        <input
          id="pedido"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={ouvindo ? "Ouvindo…" : "Quero chegar no Maracanã até 11h"}
          maxLength={300}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-text outline-none placeholder:font-normal placeholder:text-text-muted"
        />
        {temMic && (
          <button type="button" aria-label="Falar o pedido" onClick={falarPedido} className={`grid size-8 place-items-center rounded-full ${ouvindo ? "text-alerta" : "text-text-muted"}`}>
            <IcMic className="size-[18px]" />
          </button>
        )}
        <button type="submit" aria-label="Perguntar ao assistente" disabled={pendente} className="grid size-9 shrink-0 place-items-center rounded-full border border-surface-2 disabled:opacity-60">
          <IcSeta className="size-4" />
        </button>
      </form>

      {pendente && <p className="text-sm text-text-muted">O assistente está procurando o destino e conferindo as rotas…</p>}
      {erro && <p className="text-sm text-alerta">{erro}</p>}

      {r && !pendente && (
        <div className="grid gap-2.5 text-sm">
          <div className="flex items-start justify-between gap-2">
            <p className="leading-snug">{r.precisaEsclarecer ?? r.resposta}</p>
            <Ouvir texto={r.precisaEsclarecer ?? r.resposta} />
          </div>

          {r.precisaEsclarecer && r.opcoes.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {r.opcoes.map((o) => (
                <button
                  key={o.usar}
                  type="button"
                  onClick={() => perguntar(texto || r.precisaEsclarecer!, o.usar)}
                  className="rounded-pill border border-surface-2 px-3 py-1.5 text-xs font-bold"
                >
                  {o.nome}
                </button>
              ))}
            </div>
          )}

          {r.rota && (
            <>
              <ul className="grid gap-0.5 text-xs text-text-muted">
                <li>
                  Conferido em código: rota {r.conferencia.rotaEncontrada ? "existe no planejador" : "não encontrada"}
                  {r.conferencia.chegadaPrevista ? `, chegada prevista ${hhmm(r.conferencia.chegadaPrevista)}` : ""}
                  {r.conferencia.cabeNoHorario === true ? ", cabe no horário" : r.conferencia.cabeNoHorario === false ? ", não cabe no horário pedido" : ""}
                </li>
                {r.conferencia.problemas.map((p) => (
                  <li key={p} className="text-alerta">
                    {p}
                  </li>
                ))}
              </ul>
              <button type="button" onClick={seguir} className="btn-cta justify-between">
                Seguir esta rota
                <IcSeta className="size-4" />
              </button>
            </>
          )}

          {!r.rota && r.destino && (
            <button
              type="button"
              onClick={() => {
                const c = vistos.get(r.destino!.stopId) ?? origem;
                onDestino({ nome: r.destino!.nome, stopId: r.destino!.stopId, lat: c.lat, lon: c.lon });
              }}
              className="w-fit text-sm font-bold text-verde underline"
            >
              Ver rotas para {r.destino.nome} mesmo assim
            </button>
          )}

          <p className="font-mono text-[11px] text-text-muted">
            Resposta de um agente de IA ({r.modelo}){ferramentas.length ? ` · ferramentas: ${ferramentas.join(", ")}` : ""}
          </p>
        </div>
      )}
    </section>
  );
}
