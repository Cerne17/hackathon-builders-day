"use client";

import type { ChegadaApi, RotaApi } from "@repo/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Lugar, buscarChegadas, buscarLinha } from "../_lib/api";
import { Avisos } from "@/components/avisos";
import { useCaminhada, usePolling, useProximasPernas } from "../_lib/use-linhas";
import { dentroDoRio, distanciaM, hora, minutosAPe, nomeCurto, trechoDaLinha } from "../_lib/util";
import ratoAtento from "@repo/brand/rato-de-onibus/roxo/atento.png";
import ratoCorrendo from "@repo/brand/rato-de-onibus/roxo/correndo.png";
import Image from "next/image";
import { IcCheck, IcVoltar } from "./icones";
import { Linha } from "./linha";
import { Mapa } from "./mapa";
import { Ouvir } from "./ouvir";

type PernaOnibus = Extract<RotaApi["pernas"][number], { tipo: "onibus" }>;

/** Phone this close to the bus, twice in a row = boarded (GPS of the phone vs GPS of the bus). */
const EMBARQUE_M = 40;
const POLL_MS = 15_000;
/** GPS this far from the route's origin: the person is planning ahead, not leaving now. */
const LONGE_DA_PARTIDA_M = 2_000;

export function TelaChegando({
  de,
  perna,
  baldeacao,
  seguintes,
  onVoltar,
  onEmbarcou,
  usarGps = false,
}: {
  de: Lugar;
  /**
   * True when the route starts at the phone's own position ("Sua localização").
   * Only then does the walk start from the live GPS; otherwise it starts from
   * `de`, the origin the route was planned from (#134).
   */
  usarGps?: boolean;
  perna: PernaOnibus;
  baldeacao: boolean;
  /** Bus legs after this one (transfers), previewed dashed red on the map. */
  seguintes?: PernaOnibus[];
  onVoltar: () => void;
  onEmbarcou: (idVeiculo: string | null) => void;
}) {
  const ponto = perna.paradas[0];
  const lerChegadas = useCallback(() => buscarChegadas(ponto.stopId), [ponto.stopId]);
  const lerLinha = useCallback(() => buscarLinha(perna.shapeId), [perna.shapeId]);
  const { dado: chegadas, erro } = usePolling(lerChegadas, POLL_MS);
  const { dado: linha } = usePolling(lerLinha, POLL_MS);
  const [tresD, setTresD] = useState(true);
  const [usuario, setUsuario] = useState<{ lat: number; lon: number } | null>(null);
  const perto = useRef(0);
  const veiculoRef = useRef<{ lat: number; lon: number; idVeiculo: string } | undefined>(undefined);

  const daLinha = useMemo(
    () =>
      (chegadas?.chegadas ?? [])
        .filter((c) => c.shapeId === perna.shapeId)
        .sort((a, b) => (a.chegada ?? "~").localeCompare(b.chegada ?? "~")),
    [chegadas, perna.shapeId],
  );
  // Walk along the streets (#84); straight line × 1.3 until (or unless) the path arrives.
  const origemPe = usarGps && usuario ? usuario : de;
  // GPS far from a route planned elsewhere: say where the walk is counted from.
  const longeDaPartida = !usarGps && usuario !== null && distanciaM(usuario, de) > LONGE_DA_PARTIDA_M;
  const caminho = useCaminhada(origemPe, ponto);
  const aPeMin = caminho ? Math.max(1, Math.round(caminho.duracaoS / 60)) : minutosAPe(distanciaM(origemPe, ponto));
  const comGps = daLinha.filter((c) => !c.gpsMudo && c.minutos !== null);
  // Follow the first bus the person can still catch on foot (1 min of slack).
  const proximo: ChegadaApi | undefined = comGps.find((c) => c.minutos! >= aPeMin - 1);
  // A bus that reaches the stop before the person does: shown, never promised.
  const perdido = proximo ? undefined : comGps[0];
  const seguinte = comGps.filter((c) => c !== proximo && c.minutos! >= (proximo?.minutos ?? 0))[0];
  const intervalo = chegadas?.linhas.find((l) => l.shapeId === perna.shapeId)?.intervaloMin ?? null;
  const veiculo = linha?.veiculos.find((v) => v.idVeiculo === proximo?.idVeiculo);
  const eta = proximo?.minutos ?? null;

  useEffect(() => {
    veiculoRef.current = veiculo;
  }, [veiculo]);

  // Real phone GPS, only when the person is actually in Rio. Boarding is automatic:
  // the phone stays next to the bus's GPS on two readings in a row.
  useEffect(() => {
    if (!navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const u = { lat: p.coords.latitude, lon: p.coords.longitude };
        if (!dentroDoRio(u)) return;
        setUsuario(u);
        const v = veiculoRef.current;
        perto.current = v && distanciaM(u, v) < EMBARQUE_M ? perto.current + 1 : 0;
        if (perto.current >= 2) onEmbarcou(v?.idVeiculo ?? null);
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [onEmbarcou]);


  let instrucao: string;
  let etapa = 0;
  if (eta === null) instrucao = !chegadas ? "Procurando o ônibus" : perdido ? "Esse você não alcança" : "Sem ônibus no GPS agora";
  else if (eta <= 1) {
    instrucao = "O ônibus está chegando";
    etapa = 1;
  }
  else if (aPeMin >= eta) instrucao = "Corra: o ônibus chega antes de você";
  else if (eta - aPeMin <= 2) instrucao = "Saia agora para o ponto";
  else instrucao = `Saia em ${eta - aPeMin - 1} min para o ponto`;

  const base = chegadas ? Date.parse(chegadas.instante) : null;
  const bandaMin = proximo?.min && base ? Math.max(0, Math.round((Date.parse(proximo.min) - base) / 60_000)) : null;
  const bandaMax = proximo?.max && base ? Math.round((Date.parse(proximo.max) - base) / 60_000) : null;
  // Only worth showing when the band is wider than a minute.
  const banda = bandaMin !== null && bandaMax !== null && bandaMax > bandaMin ? `entre ${bandaMin} e ${bandaMax} min` : null;
  const fala =
    eta === null
      ? `${instrucao}. A linha ${perna.linha} passa a cada ${intervalo ?? "alguns"} minutos no ponto ${nomeCurto(ponto.nome)}.`
      : `${instrucao}. Ônibus ${perna.linha} chega em ${eta} minutos no ponto ${nomeCurto(ponto.nome)}. São ${aPeMin} minutos a pé.`;

  // Stable props: the parent re-renders every second (clock), the map must not redraw.
  const embarque = useMemo(
    () => ({ lat: ponto.lat, lon: ponto.lon, nome: baldeacao ? `Baldeação · ${nomeCurto(ponto.nome)}` : "Seu ponto" }),
    [ponto.lat, ponto.lon, ponto.nome, baldeacao],
  );
  const aPe = useMemo<[number, number][]>(
    () => caminho?.coords ?? [[origemPe.lon, origemPe.lat], [ponto.lon, ponto.lat]],
    [caminho, origemPe.lat, origemPe.lon, ponto.lat, ponto.lon],
  );
  const usuarioMapa = useMemo(() => ({ lat: origemPe.lat, lon: origemPe.lon }), [origemPe.lat, origemPe.lon]);
  const alvoId = (proximo ?? perdido)?.idVeiculo;
  const onibus = useMemo(
    () => (linha?.veiculos ?? []).map((v) => ({ id: v.idVeiculo, lat: v.lat, lon: v.lon, destaque: v.idVeiculo === alvoId, mudo: v.gpsMudo })),
    [linha, alvoId],
  );
  // Three strengths on the line: the stretch the passenger rides (boarding →
  // alighting) in strong red, the stretch the bus still has to cover to reach
  // the stop in the line color, and the rest of the line thin and muted.
  const alvo = linha?.veiculos.find((v) => v.idVeiculo === alvoId);
  const descida = perna.paradas.at(-1)!;
  const trecho = useMemo(
    () => (linha && alvo ? (trechoDaLinha(linha.tracado, alvo, ponto) ?? undefined) : undefined),
    [linha, alvo, ponto],
  );
  const trajeto = useMemo(
    () => (linha ? (trechoDaLinha(linha.tracado, ponto, descida) ?? undefined) : undefined),
    [linha, ponto, descida],
  );
  const proximos = useProximasPernas(seguintes);
  const desembarque = useMemo(
    () => ({ lat: descida.lat, lon: descida.lon, nome: `Desça · ${nomeCurto(descida.nome)}` }),
    [descida],
  );
  // The person is basically at the stop: one marker, no walking line.
  const noPonto = distanciaM(origemPe, ponto) < 40;
  const enquadrar = useMemo(() => [usuarioMapa, ponto, ...(veiculo ? [veiculo] : [])], [usuarioMapa, ponto, veiculo]);
  return (
    <div className="relative min-h-0 flex-1">
      <Mapa
        tracado={trecho}
        percorrido={linha?.tracado}
        trajeto={trajeto}
        proximos={proximos}
        desembarque={desembarque}
        cor={linha?.cor}
        numeroLinha={perna.linha}
        onibus={onibus}
        embarque={embarque}
        usuario={noPonto ? undefined : usuarioMapa}
        rotuloUsuario={usarGps ? "Você" : "Partida"}
        aPe={noPonto ? undefined : aPe}
        enquadrar={enquadrar}
        tresD={tresD}
        margemInferior={330}
      />

      <div className="absolute inset-x-4 top-14 z-10 flex justify-between">
        <button type="button" aria-label="Voltar" onClick={onVoltar} className="grid size-[42px] place-items-center rounded-full border border-surface-2 bg-surface">
          <IcVoltar className="size-[18px]" />
        </button>
        <div role="group" aria-label="Visão do mapa" className="flex rounded-pill border border-surface-2 bg-surface p-[3px]">
          {[true, false].map((v) => (
            <button
              key={String(v)}
              type="button"
              aria-pressed={tresD === v}
              onClick={() => setTresD(v)}
              className={`rounded-pill px-3 py-1.5 text-xs font-extrabold ${tresD === v ? "bg-text text-ink" : "text-text-muted"}`}
            >
              {v ? "3D" : "2D"}
            </button>
          ))}
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-3.5 rounded-t-[28px] border-t border-surface-2 bg-surface px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-2.5">
        <span className="h-1 w-10 self-center rounded bg-surface-2" />
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-extrabold uppercase tracking-[0.06em] text-verde">{instrucao}</span>
          <Ouvir texto={fala} />
        </div>
        <div className="flex items-end justify-between gap-3">
          <span className="text-[60px] font-extrabold leading-[0.9] tracking-[-0.03em] tabular-nums">
            {eta !== null ? (eta <= 0 ? "Agora" : eta) : intervalo ? `~${intervalo}` : "--"}
            {(eta !== null ? eta > 0 : !!intervalo) && <small className="ml-1 text-xl tracking-normal">min</small>}
          </span>
          <span className="text-right text-[13px] font-semibold leading-snug text-text-muted">
            <b className="flex items-center justify-end gap-1.5 text-[15px] text-text">
              <Linha numero={perna.linha} cor={linha?.cor} pequeno />
              {perna.destino ?? ""}
            </b>
            no ponto {nomeCurto(ponto.nome)}
            <br />
            {aPeMin} min a pé
          </span>
        </div>
        {longeDaPartida && (
          <p role="status" className="-mt-1 text-xs text-text-muted">
            Contando a pé a partir de {nomeCurto(de.nome)}, a partida desta rota.
          </p>
        )}
        <p className="-mt-1 text-xs text-text-muted">
          {eta !== null && base
            ? `Chega às ${hora(base + eta * 60_000)}${banda ? `, ${banda}` : ""}${seguinte?.minutos != null ? ` · o seguinte em ${seguinte.minutos} min` : ""}`
            : perdido
              ? `O ${perna.linha} que chega em ${perdido.minutos} min passa antes de você chegar a pé.${intervalo ? ` Pelo horário, passa a cada ${intervalo} min.` : ""}`
              : intervalo
              ? `Pelo horário planejado, passa a cada ${intervalo} min.`
              : erro ?? "Atualizando…"}
          {proximo && proximo.idadeGpsS > 120 && ` · GPS de ${Math.round(proximo.idadeGpsS / 60)} min atrás`}
        </p>
        <Avisos pontos={[ponto.stopId]} linhas={[perna.linha]} />
        <div aria-hidden className="grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((i) => (
            <i key={i} className={`h-[5px] rounded ${i <= etapa ? "bg-esmeralda" : "bg-surface-2"}`} />
          ))}
        </div>
        <div className="flex items-center gap-3 rounded-md bg-ink px-3.5 py-3 text-[13px] leading-snug">
          <Image
            src={eta !== null && aPeMin >= eta ? ratoCorrendo : ratoAtento}
            alt=""
            aria-hidden
            className="h-14 w-auto shrink-0"
          />
          <span>
            <b className="block text-sm">Vamos perceber quando você embarcar</b>
            Seu celular passa a andar junto com o GPS do ônibus.
          </span>
        </div>
        <button
          type="button"
          disabled={!chegadas}
          onClick={() => onEmbarcou(null)}
          className="flex items-center justify-center gap-1.5 self-end py-1 text-[13px] font-bold text-verde disabled:opacity-40"
        >
          <IcCheck className="size-4" /> Entrei no ônibus
        </button>
      </div>
    </div>
  );
}
