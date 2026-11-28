"use client";

import type { RespostaRotas, RotaApi } from "@repo/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Lugar, buscarRotas } from "../_lib/api";
import { dentroDoRio } from "../_lib/util";
import { iniciarRelogioPessoal } from "../_lib/relogio-pessoal";
import { BarraRelogio, useRelogio } from "./relogio";
import { ORIGENS_EXEMPLO, TelaBusca } from "./tela-busca";
import { TelaChegando } from "./tela-chegando";
import { TelaFim } from "./tela-fim";
import { IcVoltar } from "./icones";
import { TelaInicio } from "./tela-inicio";
import { TelaLinha } from "./tela-linha";
import { TelaPonto } from "./tela-ponto";
import { TelaOpcoes } from "./tela-opcoes";
import { TelaViagem } from "./tela-viagem";

type Etapa = "inicio" | "ponto" | "linha" | "busca" | "opcoes" | "chegando" | "viagem" | "fim";
/** A place in the explore screens (#58), kept on a stack for the back button. */
type Vista = { etapa: "inicio" } | { etapa: "ponto"; stopId: string } | { etapa: "linha"; shapeId: string };
type PernaOnibus = Extract<RotaApi["pernas"][number], { tipo: "onibus" }>;

/**
 * Passenger app. Opens on the map with the nearby stops (#58): stop → next
 * buses, line → its buses and ETA per stop. "Para onde vamos?" starts the trip
 * flow (#20, #21): search → options → bus arriving → on board → arrived.
 * Everything on screen comes from the passenger APIs and the shared simulated clock.
 */
export function AppPassageiro() {
  const relogio = useRelogio();
  const [etapa, setEtapa] = useState<Etapa>("inicio");
  const [pilha, setPilha] = useState<Vista[]>([{ etapa: "inicio" }]);
  const vista = pilha[pilha.length - 1];
  const abrir = (v: Vista) => {
    setPilha((p) => [...p, v]);
    setEtapa(v.etapa);
  };
  const voltar = () => {
    const resto = pilha.length > 1 ? pilha.slice(0, -1) : pilha;
    setPilha(resto);
    setEtapa(resto[resto.length - 1].etapa);
  };
  const [origem, setOrigem] = useState<Lugar>(ORIGENS_EXEMPLO[0]);
  const [origemDoGps, setOrigemDoGps] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [destino, setDestino] = useState<Lugar | null>(null);
  const [rotas, setRotas] = useState<RespostaRotas | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [rota, setRota] = useState<RotaApi | null>(null);
  const [perna, setPerna] = useState(0);
  const [idVeiculo, setIdVeiculo] = useState<string | null>(null);
  const [embarqueMs, setEmbarqueMs] = useState<number | null>(null);
  const [chegadaMs, setChegadaMs] = useState<number | null>(null);

  // Origin from the phone's GPS when in Rio; otherwise an example so the flow works anywhere.
  useEffect(() => {
    if (!navigator.geolocation) {
      void Promise.resolve().then(() => setAviso("Sem GPS neste aparelho: usando Central do Brasil como partida. Toque em Trocar para mudar."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const l = { nome: "Sua localização", lat: p.coords.latitude, lon: p.coords.longitude };
        if (dentroDoRio(l)) {
          setOrigem(l);
          setOrigemDoGps(true);
          setAviso("O ponto de partida vem do seu GPS. Toque em Trocar para ver a rota saindo de outro lugar.");
        } else setAviso("Você está fora do Rio: usando Central do Brasil como partida. Toque em Trocar para mudar.");
      },
      () => setAviso("Sem acesso ao GPS: usando Central do Brasil como partida. Toque em Trocar para mudar."),
      { timeout: 8000, maximumAge: 60_000 },
    );
  }, []);

  const pedido = useRef(0);
  function pedirRotas(de: Lugar, para: Lugar) {
    const n = ++pedido.current;
    setCarregando(true);
    setErro(null);
    setRotas(null);
    buscarRotas(de, para)
      .then((r) => n === pedido.current && setRotas(r))
      .catch((e: Error) => n === pedido.current && setErro(e.message))
      .finally(() => n === pedido.current && setCarregando(false));
  }
  const msRef = useRef<number | null>(null);
  useEffect(() => {
    msRef.current = relogio?.ms ?? null;
  }, [relogio?.ms]);

  const pernasOnibus = (rota?.pernas.filter((p) => p.tipo === "onibus") ?? []) as PernaOnibus[];
  const atual = pernasOnibus[perna];
  const deOnde: Lugar | null = !atual ? null : perna === 0 ? origem : { ...pernasOnibus[perna - 1].paradas.at(-1)! };

  const embarcou = useCallback((id: string | null) => {
    setIdVeiculo(id);
    setEmbarqueMs((t) => t ?? msRef.current);
    setEtapa("viagem");
  }, []);

  function desceu() {
    if (perna + 1 < pernasOnibus.length) {
      setPerna(perna + 1);
      setIdVeiculo(null);
      setEtapa("chegando");
    } else {
      setChegadaMs(msRef.current);
      setEtapa("fim");
    }
  }

  function recomecar() {
    setPilha([{ etapa: "inicio" }]);
    setEtapa("inicio");
    setDestino(null);
    setRota(null);
    setPerna(0);
    setEmbarqueMs(null);
    setChegadaMs(null);
  }

  return (
    <main className="relative mx-auto flex h-dvh w-full max-w-[480px] flex-col overflow-hidden bg-ink">
      <BarraRelogio
        relogio={relogio}
        onRecomecar={() => {
          iniciarRelogioPessoal();
          recomecar();
        }}
      />
      {etapa === "inicio" && (
        <TelaInicio
          origem={origem}
          origemDoGps={origemDoGps}
          onTrocarOrigem={(l) => {
            setOrigem(l);
            setOrigemDoGps(false);
          }}
          onPonto={(stopId) => abrir({ etapa: "ponto", stopId })}
          onLinha={(shapeId) => abrir({ etapa: "linha", shapeId })}
          onBuscar={() => setEtapa("busca")}
        />
      )}
      {etapa === "ponto" && vista.etapa === "ponto" && (
        <TelaPonto key={vista.stopId} stopId={vista.stopId} onVoltar={voltar} onLinha={(shapeId) => abrir({ etapa: "linha", shapeId })} />
      )}
      {etapa === "linha" && vista.etapa === "linha" && (
        <TelaLinha key={vista.shapeId} shapeId={vista.shapeId} onVoltar={voltar} onPonto={(stopId) => abrir({ etapa: "ponto", stopId })} />
      )}
      {etapa === "busca" && (
        <button
          type="button"
          aria-label="Voltar ao mapa"
          onClick={() => setEtapa(vista.etapa)}
          className="absolute left-3 top-[max(6px,env(safe-area-inset-top))] z-40 grid size-[34px] place-items-center rounded-full border border-surface-2 bg-surface"
        >
          <IcVoltar className="size-[17px]" />
        </button>
      )}
      {etapa === "busca" && (
        <TelaBusca
          origem={origem}
          origemDoGps={origemDoGps}
          aviso={aviso}
          onTrocarOrigem={(l) => {
            setOrigem(l);
            setOrigemDoGps(false);
          }}
          onDestino={(l) => {
            setDestino(l);
            pedirRotas(origem, l);
            setEtapa("opcoes");
          }}
          onRotaDoAgente={({ rota: r, destino: d, alertas, instante }) => {
            setDestino(d);
            setRotas({ instante, maisRapida: r, menosBaldeacoes: null, alertas });
            setRota(r);
            setPerna(0);
            setEtapa("chegando");
          }}
        />
      )}
      {etapa === "opcoes" && destino && (
        <TelaOpcoes
          origem={origem}
          destino={destino}
          rotas={rotas}
          carregando={carregando}
          erro={erro}
          agoraMs={relogio?.ms ?? 0}
          onVoltar={() => setEtapa("busca")}
          onEscolher={(r) => {
            setRota(r);
            setPerna(0);
            setEtapa("chegando");
          }}
        />
      )}
      {etapa === "chegando" && atual && deOnde && (
        <TelaChegando key={`c${perna}`} de={deOnde} perna={atual} baldeacao={perna > 0} onVoltar={() => setEtapa("opcoes")} onEmbarcou={embarcou} />
      )}
      {etapa === "viagem" && atual && (
        <TelaViagem key={`v${perna}`} perna={atual} idVeiculo={idVeiculo} temBaldeacao={perna + 1 < pernasOnibus.length} onDesceu={desceu} />
      )}
      {etapa === "fim" && rota && destino && (
        <TelaFim
          destino={destino.nome}
          duracaoS={embarqueMs !== null && chegadaMs !== null && chegadaMs > embarqueMs ? (chegadaMs - embarqueMs) / 1000 : null}
          previstoS={pernasOnibus.reduce((s, p) => s + p.viagemS, 0)}
          contexto={{
            servico: pernasOnibus.at(-1)?.linha,
            shapeId: pernasOnibus.at(-1)?.shapeId,
            stopId: pernasOnibus.at(-1)?.paradas.at(-1)?.stopId,
            idVeiculo: idVeiculo ?? undefined,
          }}
          onNovaViagem={recomecar}
        />
      )}
    </main>
  );
}
