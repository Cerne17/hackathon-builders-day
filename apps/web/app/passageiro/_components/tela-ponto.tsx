"use client";

import { useCallback, useMemo } from "react";
import { buscarChegadas } from "../_lib/api";
import { Avisos } from "@/components/avisos";
import { BotaoFavoritar } from "@/components/conta";
import { usePolling } from "../_lib/use-linhas";
import { IcVoltar } from "./icones";
import { Linha } from "./linha";
import { Mapa } from "./mapa";
import { Ouvir } from "./ouvir";

const POLL_MS = 15_000;

/**
 * Stop screen (#58): lines that serve it and the next buses with ETA and the
 * p10–p90 band; a bus whose GPS went silent shows its last-seen age instead
 * of an invented ETA.
 */
export function TelaPonto({
  stopId,
  onVoltar,
  onLinha,
  acoes,
}: {
  stopId: string;
  onVoltar: () => void;
  onLinha: (shapeId: string) => void;
  /** Extra controls for the header (e.g. favorite). */
  acoes?: React.ReactNode;
}) {
  const ler = useCallback(() => buscarChegadas(stopId), [stopId]);
  const { dado, erro } = usePolling(ler, POLL_MS);
  const base = dado ? Date.parse(dado.instante) : null;
  const cor = useMemo(() => new Map((dado?.linhas ?? []).map((l) => [l.shapeId, l.cor])), [dado]);
  const embarque = useMemo(() => (dado ? { lat: dado.ponto.lat, lon: dado.ponto.lon, nome: dado.ponto.nome } : undefined), [dado]);
  const enquadrar = useMemo(() => (embarque ? [embarque] : []), [embarque]);

  const minDe = (iso: string | null) => (iso && base !== null ? Math.max(0, Math.round((Date.parse(iso) - base) / 60_000)) : null);
  const ativos = (dado?.chegadas ?? []).filter((c) => !c.gpsMudo && c.minutos !== null);
  const mudos = (dado?.chegadas ?? []).filter((c) => c.gpsMudo);
  const semPrevisao = dado?.fonte === "ao_vivo" ? "Nenhuma previsão disponível neste ponto. A cobertura ao vivo está em validação." : "Nenhum ônibus com GPS a caminho agora.";
  const fala = dado
    ? ativos.length
      ? `Ponto ${dado.ponto.nome}. ${ativos
          .slice(0, 3)
          .map((c) => `Linha ${c.linha} em ${c.minutos} minutos`)
          .join(". ")}.`
      : `Ponto ${dado.ponto.nome}. ${semPrevisao}`
    : "Carregando o ponto.";

  return (
    <div className="relative min-h-0 flex-1">
      {embarque && <Mapa embarque={embarque} enquadrar={enquadrar} seguir={embarque} margemInferior={360} />}

      <div className="absolute inset-x-4 top-14 z-10 flex justify-between gap-2">
        <button type="button" aria-label="Voltar" onClick={onVoltar} className="grid size-[42px] place-items-center rounded-full border border-surface-2 bg-surface">
          <IcVoltar className="size-[18px]" />
        </button>
        <div className="flex items-center gap-2 rounded-pill border border-surface-2 bg-surface px-2 py-1">
          {dado && <BotaoFavoritar tipo="ponto" ref={stopId} rotulo={dado.ponto.nome} />}
          {acoes}
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 z-10 flex max-h-[68%] flex-col gap-3 overflow-y-auto rounded-t-[28px] border-t border-surface-2 bg-surface px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2.5">
        <span className="h-1 w-10 self-center rounded bg-surface-2" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-extrabold uppercase tracking-[0.06em] text-verde">Ponto de ônibus</p>
            <h1 className="truncate text-2xl font-extrabold">{dado?.ponto.nome ?? "…"}</h1>
          </div>
          <Ouvir texto={fala} />
        </div>
        {erro && <p className="text-sm text-alerta">{erro}</p>}

        <Avisos pontos={[stopId]} linhas={[...new Set((dado?.linhas ?? []).map((l) => l.linha))]} />

        <section className="grid gap-1">
          <h2 className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-text-muted">Próximos ônibus</h2>
          {dado && ativos.length === 0 && <p className="py-2 text-sm text-text-muted">{semPrevisao}</p>}
          <ol>
            {ativos.slice(0, 8).map((c) => {
              const min = minDe(c.min);
              const max = minDe(c.max);
              return (
                <li key={c.idVeiculo}>
                  <button
                    type="button"
                    onClick={() => onLinha(c.shapeId)}
                    className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-surface-2 py-2.5 text-left"
                  >
                    <Linha numero={c.linha} cor={cor.get(c.shapeId)} />
                    <span className="min-w-0">
                      <b className="block truncate text-sm">{c.destino ?? ""}</b>
                      <span className="block text-xs text-text-muted">
                        {min !== null && max !== null ? `entre ${min} e ${max} min` : ""}
                        {c.paradasRestantes != null ? ` · ${c.paradasRestantes} pontos antes` : ""}
                        {c.idadeGpsS > 120 ? ` · GPS de ${Math.round(c.idadeGpsS / 60)} min atrás` : ""}
                      </span>
                    </span>
                    <span className="text-right text-2xl font-extrabold tabular-nums">
                      {c.minutos === 0 ? "Agora" : c.minutos}
                      {c.minutos !== 0 && <small className="ml-0.5 text-xs font-bold">min</small>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {mudos.length > 0 && (
            <ul className="grid gap-1 pt-1 text-xs text-text-muted">
              {mudos.slice(0, 4).map((c) => (
                <li key={c.idVeiculo}>
                  Linha {c.linha}: última posição há {Math.round(c.idadeGpsS / 60)} min, sem previsão (GPS mudo)
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="grid gap-2">
          <h2 className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-text-muted">Linhas deste ponto</h2>
          <div className="flex flex-wrap gap-2">
            {(dado?.linhas ?? []).map((l) => (
              <button
                key={l.shapeId}
                type="button"
                onClick={() => onLinha(l.shapeId)}
                className="flex items-center gap-1.5 rounded-pill border border-surface-2 py-1 pl-1 pr-3 text-xs font-semibold"
              >
                <Linha numero={l.linha} cor={l.cor} pequeno />
                <span className="max-w-[10rem] truncate">{l.destino ?? l.nome ?? ""}</span>
                {l.intervaloMin !== null && <span className="text-text-muted">· {l.intervaloMin} min</span>}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
