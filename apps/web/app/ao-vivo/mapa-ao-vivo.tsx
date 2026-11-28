"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl, { type GeoJSONSource, type Map as MapaML } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { FonteResumo, VeiculoAoVivo } from "@/lib/ao-vivo";

const ESTILO = "https://tiles.openfreemap.org/styles/liberty";
const ATUALIZAR_MS = 30_000;

type Frota = { geradoEm: string; fontes: FonteResumo[]; veiculos: VeiculoAoVivo[] };

const cssVar = (nome: string, reserva: string) =>
  (typeof window !== "undefined" && getComputedStyle(document.documentElement).getPropertyValue(nome).trim()) || reserva;

const idade = (s: number | null) => (s === null ? "sem horário" : s < 60 ? `${s} s` : `${Math.round(s / 60)} min`);

const ROTULO_ESTADO: Record<FonteResumo["estado"], string> = {
  atual: "ao vivo",
  antigo: "posição antiga",
  indisponivel: "fonte indisponível",
};

/** Live SMTR fleet map (#131, first slice). Data from /api/ao-vivo/veiculos; never the replay. */
export function MapaAoVivo() {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaML | null>(null);
  const [pronto, setPronto] = useState(false);
  const [frota, setFrota] = useState<Frota | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!caixa.current) return;
    const m = new maplibregl.Map({
      container: caixa.current,
      style: ESTILO,
      center: [-43.35, -22.9],
      zoom: 10.5,
      minZoom: 9,
      maxBounds: [
        [-44.1, -23.25],
        [-42.9, -22.6],
      ],
      attributionControl: { compact: true },
    });
    mapa.current = m;
    m.on("load", () => {
      m.addSource("frota", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({
        id: "frota",
        type: "circle",
        source: "frota",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3, 14, 7],
          "circle-color": ["match", ["get", "fonte"], "brt", cssVar("--info", "royalblue"), cssVar("--esmeralda", "mediumpurple")],
          "circle-stroke-color": cssVar("--surface", "white"),
          "circle-stroke-width": 1,
          // Old readings fade: the dot marks where the bus was, not where it is.
          "circle-opacity": ["case", ["get", "atual"], 0.95, 0.35],
        },
      });
      m.on("click", "frota", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const v = f.properties as Record<string, string | number | null>;
        const quando = v.observadoEm
          ? new Date(String(v.observadoEm)).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" })
          : "sem horário";
        const el = document.createElement("div");
        el.style.cssText = "font:600 13px var(--font-body);color:var(--profundo);line-height:1.4";
        el.innerText = `${v.fonte === "brt" ? "BRT" : "Ônibus"} ${v.linha ?? v.routeId ?? "linha desconhecida"}\nVeículo ${v.idVeiculo}\nGPS às ${quando} (${idade(v.idadeS === null ? null : Number(v.idadeS))})`;
        new maplibregl.Popup({ closeButton: false }).setLngLat(e.lngLat).setDOMContent(el).addTo(m);
      });
      m.on("mouseenter", "frota", () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", "frota", () => (m.getCanvas().style.cursor = ""));
      setPronto(true);
    });
    return () => {
      m.remove();
      mapa.current = null;
    };
  }, []);

  useEffect(() => {
    let vivo = true;
    const ler = () =>
      fetch("/api/ao-vivo/veiculos", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<Frota>) : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((d) => vivo && (setFrota(d), setErro(null)))
        .catch((e: Error) => vivo && setErro(e.message));
    ler();
    const id = setInterval(ler, ATUALIZAR_MS);
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto || !frota) return;
    (m.getSource("frota") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: frota.veiculos.map((v) => ({
        type: "Feature",
        properties: v,
        geometry: { type: "Point", coordinates: [v.lon, v.lat] },
      })),
    });
  }, [pronto, frota]);

  return (
    <div className="relative h-dvh w-full">
      <div className="absolute inset-0">
        <div ref={caixa} className="h-full w-full" role="img" aria-label="Mapa da frota ao vivo" />
      </div>
      <header className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-surface-2 bg-surface px-4 py-3 text-sm">
        <b className="font-extrabold uppercase tracking-wide">Frota ao vivo · SMTR</b>
        {(frota?.fontes ?? []).map((f) => (
          <span key={f.fonte} className="flex items-center gap-1.5 font-semibold">
            <span className={`size-2.5 rounded-full ${f.fonte === "brt" ? "bg-info" : "bg-esmeralda"}`} />
            {f.fonte === "brt" ? "BRT" : "Ônibus"}: {f.veiculos}
            <span className={f.estado === "atual" ? "text-verde" : "text-alerta"}>· {ROTULO_ESTADO[f.estado]}</span>
          </span>
        ))}
        {!frota && !erro && <span className="text-text-muted">Carregando a frota…</span>}
        {erro && <span className="font-semibold text-alerta">Não conseguimos atualizar ({erro}).</span>}
        <span className="w-full text-xs text-text-muted">
          Dados GTFS-Realtime da SMTR, atualizados a cada 30 s. Ponto apagado = GPS com mais de 2 min; acima de 10 min sai do mapa.
          Previsão de chegada ao vivo ainda não disponível.
        </span>
      </header>
    </div>
  );
}
