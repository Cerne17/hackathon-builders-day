"use client";

import ratoAtento from "@repo/brand/rato-de-onibus/roxo/atento.png";
import Image from "next/image";
import type { AlertaApi, RespostaRotas, RotaApi } from "@repo/shared";
import { useEffect, useState } from "react";
import { Avisos } from "@/components/avisos";
import { BotaoFavoritar } from "@/components/conta";
import { type Lugar, buscarPontosProximos } from "../_lib/api";
import { useLinhas } from "../_lib/use-linhas";
import { hora, minutos, precoDaRota, reais } from "../_lib/util";
import { IcAPe, IcAviso, IcVoltar } from "./icones";
import { Linha } from "./linha";
import { Ouvir } from "./ouvir";

type Opcao = { rota: RotaApi; melhor: boolean; rotulo: string };

export function TelaOpcoes({
  origem,
  destino,
  rotas,
  carregando,
  erro,
  agoraMs,
  onVoltar,
  onEscolher,
}: {
  origem: Lugar;
  destino: Lugar;
  rotas: RespostaRotas | null;
  carregando: boolean;
  erro: string | null;
  agoraMs: number;
  onVoltar: () => void;
  onEscolher: (r: RotaApi) => void;
}) {
  const opcoes: Opcao[] = [];
  if (rotas?.maisRapida) opcoes.push({ rota: rotas.maisRapida, melhor: true, rotulo: "Mais rápida" });
  if (rotas?.menosBaldeacoes) opcoes.push({ rota: rotas.menosBaldeacoes, melhor: false, rotulo: "Menos baldeação" });
  const shapeIds = opcoes.flatMap((o) => o.rota.pernas.flatMap((p) => (p.tipo === "onibus" ? [p.shapeId] : [])));
  const linhas = useLinhas(shapeIds);
  const base = rotas ? Date.parse(rotas.instante) : agoraMs;
  const pertoDoDestino = usePontosPerto(destino);

  const melhor = opcoes[0]?.rota;
  const primeiro = melhor?.pernas.find((p) => p.tipo === "onibus");
  const fala = melhor && primeiro?.tipo === "onibus"
    ? `Melhor opção: ônibus ${melhor.pernas.filter((p) => p.tipo === "onibus").map((p) => (p.tipo === "onibus" ? p.linha : "")).join(" e depois ")}. ` +
      `Chega às ${hora(base + melhor.totalS * 1000)}. Custa ${reais(precoDaRota(melhor))}.`
    : "Procurando opções de ônibus.";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 px-5 pb-1 pt-16">
        <button type="button" aria-label="Voltar" onClick={onVoltar} className="grid size-[42px] shrink-0 place-items-center rounded-full border border-surface-2 bg-surface">
          <IcVoltar className="size-[18px]" />
        </button>
        <div className="min-w-0 flex-1 leading-tight">
          <b className="block truncate text-[15px]">Para {destino.nome}</b>
          <span className="block truncate text-[12.5px] text-text-muted">de {origem.nome} · agora</span>
        </div>
        <Ouvir texto={fala} />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pb-8 pt-3.5">
        {carregando && <Esqueleto />}
        {erro && <p className="rounded-md bg-surface p-4 text-sm">{erro}</p>}
        {!carregando && !erro && opcoes.length === 0 && (
          <p className="rounded-md bg-surface p-4 text-sm">
            Não achamos ônibus entre esses dois lugares agora. Tente um destino perto de um ponto de ônibus.
          </p>
        )}
        {pertoDoDestino.length > 0 && (
          <div className="grid gap-1">
            <Avisos pontos={pertoDoDestino} />
          </div>
        )}
        {opcoes.map((o) => (
          <div key={o.rotulo} className="grid gap-1.5">
            <Cartao opcao={o} base={base} linhas={linhas} alertas={rotas?.alertas ?? []} onClick={() => onEscolher(o.rota)} />
            <div className="flex flex-wrap items-center gap-2 px-1 text-xs text-text-muted">
              {[...new Map(o.rota.pernas.flatMap((p) => (p.tipo === "onibus" ? [[p.shapeId, p] as const] : []))).values()].map((p) => (
                <span key={p.shapeId} className="flex items-center gap-1.5">
                  <Linha numero={p.linha} cor={linhas.get(p.shapeId)?.cor} pequeno />
                  <BotaoFavoritar tipo="linha" ref={p.shapeId} rotulo={`Linha ${p.linha}${p.destino ? ` para ${p.destino}` : ""}`} />
                </span>
              ))}
            </div>
          </div>
        ))}
        {opcoes.some((o) => o.rota.preco?.soBilheteUnico ?? true) && (
          <p className="text-[12.5px] text-text-muted">Bilhete Único: a segunda passagem em até 3 h sai grátis. Não vale para linhas executivas.</p>
        )}
      </div>
    </div>
  );
}

function Cartao({
  opcao,
  base,
  linhas,
  alertas,
  onClick,
}: {
  opcao: Opcao;
  base: number;
  linhas: ReturnType<typeof useLinhas>;
  alertas: AlertaApi[];
  onClick: () => void;
}) {
  const { rota, melhor, rotulo } = opcao;
  const onibus = rota.pernas.filter((p) => p.tipo === "onibus");
  const primeiro = onibus[0];
  // Bus at the stop = walk to the stop + wait there.
  const iPrimeiro = rota.pernas.findIndex((p) => p.tipo === "onibus");
  const aPeAntes = rota.pernas.slice(0, iPrimeiro).reduce((s, p) => s + (p.tipo === "pe" ? p.duracaoS : 0), 0);
  const daRota = alertas.filter((a) => onibus.some((p) => p.tipo === "onibus" && (p.linha === a.servico || p.paradas.some((s) => s.stopId === a.stopId))));
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full flex-col gap-3 rounded-lg bg-surface p-4 text-left ${melhor ? "border-2 border-esmeralda" : "border border-surface-2"}`}
    >
      {melhor && <span className="self-start rounded-pill bg-esmeralda px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-[0.06em] text-on-esmeralda">{rotulo}</span>}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {rota.pernas.map((p, i) =>
            p.tipo === "pe" ? (
              p.duracaoS >= 60 ? (
                <span key={i} className="inline-flex items-center gap-0.5 text-xs font-bold text-text-muted">
                  <IcAPe className="size-[15px]" />
                  {minutos(p.duracaoS)}
                </span>
              ) : null
            ) : (
              <Linha key={i} numero={p.linha} cor={linhas.get(p.shapeId)?.cor} />
            ),
          )}
        </div>
        <div className="shrink-0 text-right">
          <b className="block text-[26px] font-extrabold leading-none">{minutos(rota.totalS)} min</b>
          <span className="text-xs font-semibold text-text-muted">chega {hora(base + rota.totalS * 1000)}</span>
        </div>
      </div>
      {primeiro?.tipo === "onibus" && (
        <div className="flex items-center gap-2 text-sm font-bold">
          {primeiro.fonteEspera === "eta" ? (
            <>
              <span className="ao-vivo size-2 rounded-full bg-esmeralda" />
              {primeiro.linha} passa no ponto em <span className="font-mono">{minutos(aPeAntes + primeiro.esperaS)}</span> min
            </>
          ) : (
            <span className="text-text-muted">Sem ônibus no GPS agora · passa a cada ~{minutos(primeiro.esperaS * 2)} min</span>
          )}
        </div>
      )}
      {daRota.slice(0, 1).map((a) => (
        <div key={a.id} className="flex items-start gap-2 rounded-md bg-alerta/10 px-3 py-2 text-[13px] font-semibold leading-snug text-alerta">
          <IcAviso className="mt-px size-4 shrink-0" />
          {a.texto}
        </div>
      ))}
      <div className="flex flex-wrap justify-between gap-2 text-[13px] font-semibold text-text-muted">
        <span>{rota.baldeacoes === 0 ? "Direto, sem baldeação" : `${rota.baldeacoes} baldeação${rota.baldeacoes > 1 ? "ões" : ""}`}</span>
        <b className="text-text">
          {rota.preco && !rota.preco.soBilheteUnico && <span className="mr-1.5 font-semibold text-text-muted">executivo</span>}
          {reais(precoDaRota(rota))}
        </b>
      </div>
    </button>
  );
}

function Esqueleto() {
  return (
    <>
      {[0, 1].map((i) => (
        <div key={i} className="h-36 animate-pulse rounded-lg bg-surface" />
      ))}
      <div className="flex flex-col items-center gap-2">
        <Image src={ratoAtento} alt="" aria-hidden className="h-24 w-auto" />
        <p className="text-center text-[12.5px] text-text-muted">Calculando rotas com os ônibus de agora…</p>
      </div>
    </>
  );
}

/** Stops within 400 m of the destination: their alerts show before the options (#59). */
function usePontosPerto(destino: Lugar) {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    let vivo = true;
    buscarPontosProximos(destino, 400)
      .then((ps) => vivo && setIds(ps.slice(0, 15).map((p) => p.stopId)))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [destino]);
  return ids;
}
