"use client";

import { useCallback, useMemo } from "react";
import { buscarLinha } from "../_lib/api";
import { Avisos } from "@/components/avisos";
import { BotaoFavoritar } from "@/components/conta";
import { usePolling } from "../_lib/use-linhas";
import { IcVoltar } from "./icones";
import { Linha } from "./linha";
import { Mapa } from "./mapa";

const POLL_MS = 15_000;

/**
 * Line screen (#58): the shape, its buses on the map and the next bus ETA at
 * each stop. Tapping a stop (map or list) opens the stop screen.
 */
export function TelaLinha({
  shapeId,
  onVoltar,
  onPonto,
  acoes,
}: {
  shapeId: string;
  onVoltar: () => void;
  onPonto: (stopId: string) => void;
  acoes?: React.ReactNode;
}) {
  const ler = useCallback(() => buscarLinha(shapeId), [shapeId]);
  const { dado: linha, erro } = usePolling(ler, POLL_MS);

  const paradas = useMemo(() => (linha?.pontos ?? []).map((p) => ({ lat: p.lat, lon: p.lon })), [linha?.pontos]);
  const paradasIds = useMemo(() => (linha?.pontos ?? []).map((p) => p.stopId), [linha?.pontos]);
  const onibus = useMemo(
    () => (linha?.veiculos ?? []).map((v) => ({ id: v.idVeiculo, lat: v.lat, lon: v.lon, destaque: !v.gpsMudo, mudo: v.gpsMudo, rotulo: `${v.modal === "brt" ? "BRT" : "Ônibus"} · ${v.idVeiculo} · GPS há ${v.idadeS} s${v.registradoEm ? ` · ${new Date(v.registradoEm).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""}` })),
    [linha?.veiculos],
  );
  const enquadrar = useMemo(() => paradas.filter((_, i, a) => i === 0 || i === a.length - 1 || i % 8 === 0), [paradas]);
  const ativos = (linha?.veiculos ?? []).filter((v) => !v.gpsMudo).length;

  return (
    <div className="relative min-h-0 flex-1">
      <Mapa
        tracado={linha?.tracado}
        cor={linha?.cor}
        numeroLinha={linha?.linha}
        paradas={paradas}
        paradasIds={paradasIds}
        onPonto={onPonto}
        onibus={onibus}
        enquadrar={enquadrar}
        margemInferior={300}
      />

      <div className="absolute inset-x-4 top-14 z-10 flex justify-between gap-2">
        <button type="button" aria-label="Voltar" onClick={onVoltar} className="grid size-[42px] place-items-center rounded-full border border-surface-2 bg-surface">
          <IcVoltar className="size-[18px]" />
        </button>
        <div className="flex items-center gap-2 rounded-pill border border-surface-2 bg-surface px-2 py-1">
          {linha && (
            <BotaoFavoritar tipo="linha" ref={shapeId} rotulo={`Linha ${linha.linha}${linha.destino ? ` para ${linha.destino}` : ""}`} />
          )}
          {acoes}
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 z-10 flex max-h-[55%] flex-col gap-3 rounded-t-[28px] border-t border-surface-2 bg-surface px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2.5">
        <span className="h-1 w-10 self-center rounded bg-surface-2" />
        <div className="flex items-center gap-2">
          {linha && <Linha numero={linha.linha} cor={linha.cor} />}
          <h1 className="min-w-0 truncate text-lg font-extrabold">{linha ? `para ${linha.destino ?? linha.nome ?? ""}` : "…"}</h1>
        </div>
        <p className="text-xs text-text-muted">
          {linha
            ? `${ativos} ônibus com GPS agora${linha.intervaloMin !== null ? ` · planejado a cada ${linha.intervaloMin} min` : ""}`
            : (erro ?? "Carregando a linha…")}
        </p>
        {linha?.fonte === "ao_vivo" && <p className="text-xs text-text-muted">Previsões ao vivo disponíveis somente nas linhas já validadas.</p>}
        {linha && <Avisos linhas={[linha.linha]} />}
        <ol className="-mx-1 min-h-0 overflow-y-auto">
          {(linha?.pontos ?? []).map((p) => (
            <li key={`${p.seq}-${p.stopId}`}>
              <button
                type="button"
                onClick={() => onPonto(p.stopId)}
                className="grid w-full grid-cols-[1fr_auto] items-center gap-3 border-b border-surface-2 px-1 py-2 text-left"
              >
                <span className="truncate text-sm">{p.nome}</span>
                <span className="text-sm font-bold tabular-nums">
                  {p.proximoMin === null ? <span className="font-normal text-text-muted">—</span> : p.proximoMin === 0 ? "Agora" : `${p.proximoMin} min`}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
