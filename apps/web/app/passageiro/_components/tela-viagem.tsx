"use client";

import type { RotaApi } from "@repo/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buscarChegadas, buscarLinha } from "../_lib/api";
import { Avisos } from "@/components/avisos";
import { usePolling, useProximasPernas } from "../_lib/use-linhas";
import { distanciaM, hora, nomeCurto, trechoDaLinha } from "../_lib/util";
import { IcAviso, IcCheck, IcSino } from "./icones";
import { Linha } from "./linha";
import { Mapa } from "./mapa";
import ratoEmbarcado from "@repo/brand/rato-de-onibus/roxo/embarcado.png";
import Image from "next/image";
import { Ouvir } from "./ouvir";
import { GavetaRelato } from "./relato";

type PernaOnibus = Extract<RotaApi["pernas"][number], { tipo: "onibus" }>;

const POLL_MS = 15_000;
/** Vibrate this many stops before getting off. */
const AVISO_PARADAS = 2;
/** Pause on "Desça agora" before moving on by itself. */
const AVANCO_AUTOMATICO_MS = 6000;

export function TelaViagem({
  perna,
  idVeiculo,
  temBaldeacao,
  seguintes,
  onDesceu,
}: {
  perna: PernaOnibus;
  idVeiculo: string | null;
  temBaldeacao: boolean;
  /** Bus legs after this one (transfers), previewed dashed red on the map. */
  seguintes?: PernaOnibus[];
  onDesceu: () => void;
}) {
  const destino = perna.paradas.at(-1)!;
  const lerChegadas = useCallback(() => buscarChegadas(destino.stopId, "desembarque"), [destino.stopId]);
  const lerLinha = useCallback(() => buscarLinha(perna.shapeId), [perna.shapeId]);
  const { dado: chegadas } = usePolling(lerChegadas, POLL_MS);
  const { dado: linha } = usePolling(lerLinha, POLL_MS);
  const [notificar, setNotificar] = useState(false);
  const [relatando, setRelatando] = useState(false);
  const vibrou = useRef(false);

  // The bus we are on: the one we boarded, else the next of this line to reach our stop.
  const minha = useMemo(() => {
    const daLinha = (chegadas?.chegadas ?? []).filter((c) => c.shapeId === perna.shapeId && c.minutos !== null);
    return daLinha.find((c) => c.idVeiculo === idVeiculo) ?? daLinha.sort((a, b) => (a.minutos ?? 0) - (b.minutos ?? 0))[0];
  }, [chegadas, perna.shapeId, idVeiculo]);
  const veiculo = linha?.veiculos.find((v) => v.idVeiculo === (minha?.idVeiculo ?? idVeiculo));

  // Next stop: nearest stop of the leg to the bus, or the one after it once passed.
  const proximaParada = useMemo(() => {
    if (!veiculo) return perna.paradas[1] ?? destino;
    let i = 0;
    perna.paradas.forEach((p, k) => {
      if (distanciaM(p, veiculo) < distanciaM(perna.paradas[i], veiculo)) i = k;
    });
    return distanciaM(perna.paradas[i], veiculo) < 60 ? (perna.paradas[i + 1] ?? destino) : perna.paradas[i];
  }, [veiculo, perna.paradas, destino]);

  const restantes = minha?.paradasRestantes ?? perna.paradas.length - 1;
  const min = minha?.minutos ?? Math.round(perna.viagemS / 60);
  const chegou = restantes <= 0 || (veiculo ? distanciaM(veiculo, destino) < 80 : false);
  const base = chegadas ? Date.parse(chegadas.instante) : null;

  // The bus reached the alighting stop: move on by itself, no tap needed.
  // The parent re-renders every second (clock), so keep the callback in a ref
  // instead of restarting the timer each time.
  const aoDescer = useRef(onDesceu);
  useEffect(() => {
    aoDescer.current = onDesceu;
  }, [onDesceu]);
  const pronto = !!chegadas && chegou;
  useEffect(() => {
    if (!pronto) return;
    const id = setTimeout(() => aoDescer.current(), AVANCO_AUTOMATICO_MS);
    return () => clearTimeout(id);
  }, [pronto]);

  useEffect(() => {
    if (restantes <= AVISO_PARADAS && !vibrou.current) {
      vibrou.current = true;
      try {
        navigator.vibrate?.([300, 150, 300]);
      } catch {}
    }
  }, [restantes]);

  // Web version of the lock-screen widget: one notification, replaced on every update.
  useEffect(() => {
    if (!notificar || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    try {
      new Notification(`${perna.linha} · ${chegou ? "desça agora" : `desça em ${restantes} pontos`}`, {
        body: `${nomeCurto(destino.nome)} · ${min} min`,
        tag: "viagem",
        silent: true,
      });
    } catch {}
  }, [notificar, restantes, min, chegou, perna.linha, destino.nome]);

  // Until the arrivals API answers, do not show a stop count it did not give.
  const carregando = !chegadas;
  const instrucao = carregando
    ? "Localizando seu ônibus"
    : chegou
      ? "Desça agora"
      : restantes === 1
        ? "Desça no próximo ponto"
        : `Desça em ${restantes} pontos`;
  const fala = `Você está no ${perna.linha}. ${instrucao}, em ${nomeCurto(destino.nome)}. ${chegou ? "" : `Faltam ${min} minutos. O celular vibra ${AVISO_PARADAS} pontos antes.`}`;

  const paradas = useMemo(() => perna.paradas.map((p) => ({ lat: p.lat, lon: p.lon })), [perna.paradas]);
  const desembarque = useMemo(() => ({ lat: destino.lat, lon: destino.lon, nome: nomeCurto(destino.nome) }), [destino]);
  const onibus = useMemo(
    () => (veiculo ? [{ id: veiculo.idVeiculo, lat: veiculo.lat, lon: veiculo.lon, destaque: true, mudo: veiculo.gpsMudo }] : []),
    [veiculo],
  );
  const seguir = useMemo(() => (veiculo ? { lat: veiculo.lat, lon: veiculo.lon } : undefined), [veiculo]);
  // The ride fills in as the bus moves: boarding → bus in green (already ridden),
  // bus → alighting in strong red (still to ride); the rest of the line dark gray.
  const trajeto = useMemo(
    () => (linha ? (trechoDaLinha(linha.tracado, veiculo ?? perna.paradas[0], destino) ?? undefined) : undefined),
    [linha, veiculo, perna.paradas, destino],
  );
  const passado = useMemo(
    () => (linha && veiculo ? (trechoDaLinha(linha.tracado, perna.paradas[0], veiculo) ?? undefined) : undefined),
    [linha, veiculo, perna.paradas],
  );
  const proximos = useProximasPernas(seguintes);
  const enquadrar = useMemo(() => [perna.paradas[0], destino], [perna.paradas, destino]);

  return (
    <div className="relative min-h-0 flex-1">
      <div className="absolute inset-x-0 top-0 bottom-[44%]">
        <Mapa percorrido={linha?.tracado} trajeto={trajeto} passado={passado} proximos={proximos} cor={linha?.cor} numeroLinha={perna.linha} onibus={onibus} paradas={paradas} desembarque={desembarque} seguir={seguir} enquadrar={enquadrar} tresD={false} />
      </div>

      <div className="absolute inset-x-3.5 top-14 z-10 grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-[20px] bg-profundo px-4 py-3.5 text-on-profundo">
        <span className="flex items-center gap-2 text-xs font-bold opacity-80">
          <Linha numero={perna.linha} cor={linha?.cor} pequeno />
          Você está no ônibus
        </span>
        <span className="row-span-2 text-right text-[30px] font-extrabold leading-none tabular-nums">
          {carregando ? "--" : min}
          <small className="block text-[11px] font-semibold opacity-80">min</small>
        </span>
        <b className="text-[22px] font-extrabold leading-tight">{instrucao}</b>
      </div>
      <Ouvir texto={fala} className="absolute left-4 top-[164px] z-10" />

      <div className="absolute inset-x-0 bottom-0 top-[52%] z-10 flex flex-col gap-3 rounded-t-[28px] border-t border-surface-2 bg-surface px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2.5">
        <span className="h-1 w-10 self-center rounded bg-surface-2" />
        <div className="h-1.5 overflow-hidden rounded bg-surface-2">
          <i
            className="block h-full bg-esmeralda transition-[width] duration-700"
            style={{ width: `${Math.round(100 * (1 - restantes / Math.max(1, perna.paradas.length - 1)))}%` }}
          />
        </div>
        <div className="max-h-28 overflow-y-auto empty:hidden">
          <Avisos pontos={[destino.stopId]} linhas={[perna.linha]} />
        </div>
        <div className="flex flex-col gap-0.5 text-sm">
          <div className="grid grid-cols-[20px_1fr_auto] items-center gap-2.5">
            <span className="size-3.5 justify-self-center rounded-full border-[3px] bg-surface" style={{ borderColor: "currentColor" }} />
            <span className="truncate">
              Próximo: <b className="font-extrabold">{nomeCurto(proximaParada.nome)}</b>
            </span>
          </div>
          <div className="ml-[8.5px] h-3.5 w-[3px] rounded bg-surface-2" />
          <div className="pl-[30px] text-[12.5px] font-semibold text-text-muted">
            {carregando
              ? "Atualizando…"
              : restantes - 1 === 1
                ? `1 ponto depois · vibra ${AVISO_PARADAS} antes de descer`
                : `${Math.max(0, restantes - 1)} pontos depois · vibra ${AVISO_PARADAS} antes de descer`}
          </div>
          <div className="ml-[8.5px] h-3.5 w-[3px] rounded bg-surface-2" />
          <div className="grid grid-cols-[20px_1fr_auto] items-center gap-2.5">
            <span className="size-3.5 justify-self-center rounded-[3px] bg-text" />
            <b className="truncate font-extrabold">{nomeCurto(destino.nome)}</b>
            <time className="font-mono text-[12.5px] text-text-muted">{base ? hora(base + min * 60_000) : ""}</time>
          </div>
        </div>
        <Image
          src={ratoEmbarcado}
          alt=""
          aria-hidden
          className="mx-auto mt-auto h-auto max-h-28 w-auto rounded-lg"
        />
        <button
          type="button"
          onClick={() => setRelatando(true)}
          className="flex min-h-12 items-center justify-center gap-2 rounded-md border border-surface-2 bg-ink text-sm font-extrabold"
        >
          <IcAviso className="size-[17px] text-alerta" /> Reportar problema
        </button>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-pressed={notificar}
            onClick={async () => {
              if (!notificar && typeof Notification !== "undefined" && Notification.permission === "default") await Notification.requestPermission().catch(() => {});
              setNotificar((v) => !v);
            }}
            className="flex items-center gap-2 text-[13px] font-bold"
          >
            <span className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${notificar ? "bg-esmeralda" : "bg-surface-2"}`}>
              <span className={`absolute top-[3px] size-[18px] rounded-full bg-surface transition-[left] ${notificar ? "left-[19px]" : "left-[3px]"}`} />
            </span>
            <IcSino className="size-4" /> Avisar fora do app
          </button>
          <button type="button" onClick={onDesceu} className={`flex items-center gap-1.5 rounded-md px-3.5 py-2.5 text-sm font-extrabold ${chegou ? "bg-esmeralda text-on-esmeralda" : "text-verde"}`}>
            <IcCheck className="size-4" />
            {temBaldeacao ? "Desci para a baldeação" : "Cheguei"}
          </button>
        </div>
      </div>
      {relatando && (
        <GavetaRelato
          onFechar={() => setRelatando(false)}
          contexto={{
            servico: perna.linha,
            shapeId: perna.shapeId,
            stopId: proximaParada.stopId,
            idVeiculo: veiculo?.idVeiculo,
            lat: veiculo?.lat,
            lon: veiculo?.lon,
          }}
        />
      )}
    </div>
  );
}
