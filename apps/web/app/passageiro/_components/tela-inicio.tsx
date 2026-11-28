"use client";

import type { PontoApi } from "@repo/shared";
import { useEffect, useMemo, useState } from "react";
import { Avisos } from "@/components/avisos";
import { Entrar, useFavoritos } from "@/components/conta";
import { type Lugar, buscarPontosProximos } from "../_lib/api";
import { minutosAPe } from "../_lib/util";
import { IcPin, IcSeta } from "./icones";
import { Mapa } from "./mapa";
import { ORIGENS_EXEMPLO } from "./tela-busca";

/**
 * Home (#58, fluxo 1): the map around the passenger with the nearby stops.
 * Tap a stop to see its next buses; "Para onde vamos?" opens the trip flow.
 */
export function TelaInicio({
  origem,
  origemDoGps,
  onTrocarOrigem,
  onPonto,
  onLinha,
  onBuscar,
}: {
  origem: Lugar;
  origemDoGps: boolean;
  onTrocarOrigem: (l: Lugar) => void;
  onPonto: (stopId: string) => void;
  onLinha: (shapeId: string) => void;
  onBuscar: () => void;
}) {
  const [pontos, setPontos] = useState<PontoApi[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    buscarPontosProximos(origem)
      .then((p) => vivo && (setPontos(p), setErro(null)))
      .catch((e: Error) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [origem]);

  const usuario = useMemo(() => ({ lat: origem.lat, lon: origem.lon }), [origem.lat, origem.lon]);
  const enquadrar = useMemo(() => [usuario, ...(pontos ?? []).slice(0, 6)], [usuario, pontos]);

  return (
    <div className="relative min-h-0 flex-1">
      <Mapa key={`${origem.lat},${origem.lon}`} pontos={pontos ?? []} onPonto={onPonto} usuario={usuario} enquadrar={enquadrar} margemInferior={320} />

      <div className="absolute inset-x-0 bottom-0 z-10 flex max-h-[60%] flex-col gap-3 rounded-t-[28px] border-t border-surface-2 bg-surface px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2.5">
        <span className="h-1 w-10 self-center rounded bg-surface-2" />
        <button type="button" onClick={onBuscar} className="btn-cta justify-between text-lg">
          Para onde vamos?
          <IcSeta className="size-5" />
        </button>
        <Favoritos onPonto={onPonto} onLinha={onLinha} />
        <div className="flex items-baseline justify-between gap-2">
          <h1 className="text-[13px] font-extrabold uppercase tracking-[0.06em] text-verde">Pontos perto de você</h1>
          <span className="truncate text-xs text-text-muted">
            {origem.nome}
            {origemDoGps ? " · seu GPS" : ""}
          </span>
        </div>
        {erro && <p className="text-sm text-alerta">{erro}</p>}
        <ol className="-mx-1 min-h-0 overflow-y-auto">
          {pontos === null && !erro && <li className="px-1 py-2 text-sm text-text-muted">Procurando pontos…</li>}
          {pontos?.length === 0 && <li className="px-1 py-2 text-sm text-text-muted">Nenhum ponto a 600 m. Escolha outro lugar abaixo.</li>}
          {pontos?.slice(0, 8).map((p) => (
            <li key={p.stopId}>
              <button
                type="button"
                onClick={() => onPonto(p.stopId)}
                className="grid w-full grid-cols-[36px_1fr_auto] items-center gap-3 border-b border-surface-2 px-1 py-2.5 text-left"
              >
                <span className="grid size-9 place-items-center rounded-full bg-ink">
                  <IcPin className="size-[17px]" />
                </span>
                <b className="truncate text-[15px] font-bold">{p.nome}</b>
                <span className="text-xs text-text-muted">
                  {p.distanciaM ?? "?"} m · {minutosAPe(p.distanciaM ?? 0)} min
                </span>
              </button>
            </li>
          ))}
        </ol>
        {!origemDoGps && (
          <div className="flex flex-wrap gap-2 text-xs">
            {ORIGENS_EXEMPLO.map((l) => (
              <button
                key={l.nome}
                type="button"
                aria-pressed={l.nome === origem.nome}
                onClick={() => onTrocarOrigem(l)}
                className={`rounded-pill border px-3 py-1 font-bold ${l.nome === origem.nome ? "border-text" : "border-surface-2 text-text-muted"}`}
              >
                {l.nome}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Signed-in passenger: favorites with the SMTR alerts on any of them first
 * (#59). Anonymous: a sign-in link that comes back here.
 */
function Favoritos({ onPonto, onLinha }: { onPonto: (stopId: string) => void; onLinha: (shapeId: string) => void }) {
  const { status, favoritos } = useFavoritos();
  if (status === "anonimo") return <Entrar texto="Entre para favoritar pontos e linhas e ver os avisos deles aqui" />;
  if (status !== "pronto" || favoritos.length === 0) return null;
  return (
    <section aria-label="Seus favoritos" className="grid gap-2">
      <Avisos pontos={favoritos.filter((f) => f.tipo === "ponto").map((f) => f.ref)} linhas={favoritos.filter((f) => f.tipo === "linha").map((f) => f.ref)} />
      <div className="flex gap-2 overflow-x-auto pb-1">
        {favoritos.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => (f.tipo === "ponto" ? onPonto(f.ref) : onLinha(f.ref))}
            className="shrink-0 rounded-pill border border-surface-2 bg-ink px-3 py-1.5 text-xs font-bold"
          >
            {f.rotulo}
          </button>
        ))}
      </div>
    </section>
  );
}
