"use client";

import type { ResultadoBuscaApi } from "@repo/shared";
import Image from "next/image";
import simbolo from "@repo/brand/rato-de-onibus/simbolo-opcao-1.png";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type Lugar, buscarPontos } from "../_lib/api";
import { criarReconhecimento } from "../_lib/voz";
import { IcAlvo, IcMic, IcPin, IcSeta } from "./icones";
import { Assistente } from "./assistente";
import { Ouvir } from "./ouvir";

/** Places to try the app from outside Rio (judges): real coordinates, no GPS needed. */
export const ORIGENS_EXEMPLO: Lugar[] = [
  { nome: "Central do Brasil", lat: -22.9035, lon: -43.1909 },
  { nome: "Madureira", lat: -22.8719, lon: -43.3376 },
  { nome: "Metrô Vicente de Carvalho", lat: -22.8541, lon: -43.3127 },
];
const DESTINOS_EXEMPLO: (Lugar & { sub: string })[] = [
  { nome: "Maracanã", sub: "Estádio", lat: -22.9122, lon: -43.2302 },
  { nome: "Saens Peña", sub: "Tijuca", lat: -22.9243, lon: -43.2326 },
  { nome: "Copacabana", sub: "Posto 5", lat: -22.9711, lon: -43.1863 },
];

const semInscricao = () => () => {};

export function TelaBusca({
  origem,
  origemDoGps,
  aviso,
  onTrocarOrigem,
  onDestino,
  onRotaDoAgente,
  onVerMapa,
}: {
  origem: Lugar;
  origemDoGps: boolean;
  aviso: string | null;
  onTrocarOrigem: (l: Lugar) => void;
  onDestino: (l: Lugar) => void;
  /** Opens the map with the stops near the person. */
  onVerMapa?: () => void;
  /** Route planned by the trip agent from a natural-language request (#60). */
  onRotaDoAgente?: Parameters<typeof Assistente>[0]["onRota"];
}) {
  const [texto, setTexto] = useState("");
  const [resultados, setResultados] = useState<ResultadoBuscaApi[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ouvindo, setOuvindo] = useState(false);
  const [trocando, setTrocando] = useState(false);
  const temMic = useSyncExternalStore(semInscricao, () => criarReconhecimento() !== null, () => false);
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = texto.trim();
    if (q.length < 2) return;
    const ctl = new AbortController();
    const id = setTimeout(() => {
      setBuscando(true);
      buscarPontos(q, ctl.signal)
        .then((r) => {
          setResultados(r);
          setErro(null);
        })
        .catch((e: Error) => e.name !== "AbortError" && setErro(e.message))
        .finally(() => setBuscando(false));
    }, 250);
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [texto]);

  function falarDestino() {
    const r = criarReconhecimento();
    if (!r) return;
    setOuvindo(true);
    r.onresult = (e) => setTexto(e.results[0][0].transcript);
    r.onend = r.onerror = () => setOuvindo(false);
    r.start();
  }

  const escolher = (p: ResultadoBuscaApi) => (trocando ? (onTrocarOrigem(p), setTrocando(false), setTexto("")) : onDestino(p));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-8 pt-16">
      <div className="flex items-center gap-3">
        <Image src={simbolo} alt="" width={64} className="rounded-md" priority />
        <span className="kicker text-[11px] text-text-muted">Rato de Ônibus</span>
      </div>
      <div className="flex items-start justify-between gap-3">
        <h1 className="display text-[2rem] leading-none">
          {trocando ? "De onde você sai?" : "Para onde você vai?"}
        </h1>
        <Ouvir texto="Para onde você vai? Fale o destino no microfone ou toque numa sugestão." />
      </div>

      <div className="flex flex-col rounded-lg border border-surface-2 bg-surface p-1.5">
        <div className="flex items-center gap-2.5 px-3 py-2.5 text-[13px]">
          <span className="size-2.5 shrink-0 rounded-full border-[3px] border-verde" />
          <span className="min-w-0 flex-1 truncate">
            Saindo de <b className="font-bold">{origem.nome}</b>
            {origemDoGps && <span className="text-text-muted"> · seu GPS</span>}
          </span>
          <button type="button" className="py-1 text-[13px] font-bold text-verde" onClick={() => setTrocando((v) => !v)}>
            {trocando ? "Cancelar" : "Trocar"}
          </button>
        </div>
        <form
          className="flex items-center gap-2.5 rounded-[18px] bg-ink px-3.5 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (resultados[0]) escolher(resultados[0]);
          }}
        >
          <span className="size-2.5 shrink-0 rounded-[2px] bg-text" />
          <label htmlFor="destino" className="sr-only">
            {trocando ? "Origem" : "Destino"}
          </label>
          <input
            id="destino"
            ref={entrada}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={ouvindo ? "Ouvindo…" : trocando ? "Ponto de partida" : "Digite ou fale o destino"}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-lg font-bold text-text outline-none placeholder:font-semibold placeholder:text-text-muted"
          />
          {temMic && (
            <button type="button" aria-label="Falar o destino" onClick={falarDestino} className={`grid size-9 place-items-center rounded-full ${ouvindo ? "text-alerta" : "text-text-muted"}`}>
              <IcMic className="size-5" />
            </button>
          )}
          <button type="submit" aria-label="Buscar" className="grid size-10 shrink-0 place-items-center rounded-full bg-esmeralda text-on-esmeralda">
            <IcSeta className="size-[18px]" />
          </button>
        </form>
      </div>

      {erro && <p className="text-sm text-alerta">{erro}</p>}

      {!trocando && onRotaDoAgente && <Assistente origem={origem} onRota={onRotaDoAgente} onDestino={onDestino} />}

      {texto.trim().length >= 2 ? (
        <Lista titulo={buscando ? "Buscando…" : resultados.length ? "Pontos encontrados" : "Nenhum ponto com esse nome"}>
          {resultados.map((p) => (
            <ItemLista key={p.stopId} titulo={p.nome} sub={p.linhas.length ? `Linhas ${p.linhas.slice(0, 6).join(", ")}` : "Ponto de ônibus"} onClick={() => escolher(p)} />
          ))}
        </Lista>
      ) : trocando ? (
        <Lista titulo="Exemplos para testar">
          {ORIGENS_EXEMPLO.map((l) => (
            <ItemLista key={l.nome} titulo={l.nome} sub="Ponto de partida" onClick={() => (onTrocarOrigem(l), setTrocando(false))} />
          ))}
        </Lista>
      ) : (
        <Lista titulo="Toque para testar">
          {DESTINOS_EXEMPLO.map((l) => (
            <ItemLista key={l.nome} titulo={l.nome} sub={l.sub} onClick={() => onDestino(l)} />
          ))}
        </Lista>
      )}

      {onVerMapa && !trocando && texto.trim().length < 2 && (
        <button
          type="button"
          onClick={onVerMapa}
          className="grid grid-cols-[40px_1fr_auto] items-center gap-3 rounded-lg border border-surface-2 bg-surface px-3 py-3 text-left"
        >
          <span className="grid size-10 place-items-center rounded-full bg-ink">
            <IcPin className="size-[18px]" />
          </span>
          <span className="min-w-0">
            <b className="block text-[15px] font-bold">Ver pontos perto de você</b>
            <span className="block text-[12.5px] text-text-muted">Mapa com os próximos ônibus de cada ponto</span>
          </span>
          <span className="text-text-muted">›</span>
        </button>
      )}

      {aviso && (
        <div className="flex items-center gap-2.5 rounded-md bg-profundo px-3.5 py-3 text-[13px] font-semibold leading-snug text-on-profundo">
          <IcAlvo className="size-[18px] shrink-0 text-esmeralda" />
          {aviso}
        </div>
      )}
    </div>
  );
}

function Lista({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="pb-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-text-muted">{titulo}</span>
      {children}
    </div>
  );
}

function ItemLista({ titulo, sub, onClick }: { titulo: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="grid grid-cols-[40px_1fr_auto] items-center gap-3 border-b border-surface-2 py-2.5 text-left last:border-b-0">
      <span className="grid size-10 place-items-center rounded-full bg-surface">
        <IcPin className="size-[18px]" />
      </span>
      <span className="min-w-0">
        <b className="block truncate text-[15px] font-bold">{titulo}</b>
        <span className="block truncate text-[12.5px] text-text-muted">{sub}</span>
      </span>
      <span className="text-text-muted">›</span>
    </button>
  );
}
