"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl, { type GeoJSONSource, type Map as MapaML, type Marker } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { AVISO_SEM_MAPA, webglDisponivel } from "@/lib/webgl";
import { corNoMapa } from "../_lib/util";
import { IcRecentralizar, IcVisaoGeral } from "./icones";

/** Free vector tiles, no key (openfreemap.org). Liberty has 3D buildings. */
const ESTILO = "https://tiles.openfreemap.org/styles/liberty";
/** Centro do Rio: fallback when nothing else is on the map. */
const CENTRO: [number, number] = [-43.1909, -22.9035];

export type Ponto = { lat: number; lon: number };

/**
 * Camera mode, like a navigation app (#163, #164): "auto" frames and follows
 * by itself; "livre" after the person drags, zooms or rotates (nothing pulls
 * the camera back); "geral" shows the whole trip. "Recentralizar" returns to auto.
 */
type ModoCamera = "auto" | "livre" | "geral";
export type OnibusNoMapa = Ponto & { id: string; rotulo?: string; destaque?: boolean; mudo?: boolean };

export type PropsMapa = {
  /** [lon, lat] polyline of the line being followed. */
  tracado?: [number, number][];
  /** Rest of the line, outside what this trip uses (drawn thin and muted). */
  percorrido?: [number, number][];
  /** Stretch the passenger still rides, boarding (or bus) → alighting: strong trip color (--mapa-trajeto), on top. */
  trajeto?: [number, number][];
  /** Stretch the bus already covered with the passenger on board: muted (--mapa-passado). */
  passado?: [number, number][];
  /** Next bus legs of the trip (transfers): dashed in the trip color, so the whole way to the destination shows. */
  proximos?: [number, number][][];
  cor?: string | null;
  onibus?: OnibusNoMapa[];
  numeroLinha?: string;
  /** Live GPS stays at its last measured position. */
  semAnimacao?: boolean;
  paradas?: Ponto[];
  embarque?: Ponto & { nome: string };
  desembarque?: Ponto & { nome: string };
  usuario?: Ponto;
  /** Label of the `usuario` dot: "Você" on the live GPS, "Partida" on a chosen origin. */
  rotuloUsuario?: string;
  /** Walking path, [lon, lat]. */
  aPe?: [number, number][];
  /** Keep this point in view (the followed bus). */
  seguir?: Ponto;
  /** Points the first view must contain. */
  enquadrar?: Ponto[];
  tresD?: boolean;
  /** Pixels hidden by panels at the bottom, so framing keeps things visible. */
  margemInferior?: number;
  /** Tappable bus stops (home map, #58). */
  pontos?: (Ponto & { stopId: string; nome: string })[];
  /** Stop tapped: on `pontos`, or on `paradas` when they carry a stopId. */
  onPonto?: (stopId: string) => void;
  /** Stop ids along `paradas`, same order, so line stops are tappable too. */
  paradasIds?: string[];
  /** Distance from the top (px) of the Recentralizar / Visão geral buttons, below the screen's own top overlays. */
  topoControles?: number;
};

function cssVar(nome: string, fallback: string) {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(nome).trim() || fallback;
}

const linhaGeo = (coords: [number, number][] | undefined) => ({
  type: "Feature" as const,
  properties: {},
  geometry: { type: "LineString" as const, coordinates: coords && coords.length > 1 ? coords : [] },
});
const multiGeo = (linhas: [number, number][][] | undefined) => ({
  type: "Feature" as const,
  properties: {},
  geometry: { type: "MultiLineString" as const, coordinates: (linhas ?? []).filter((l) => l.length > 1) },
});
const pontosGeo = (ps: Ponto[] | undefined, ids?: string[]) => ({
  type: "FeatureCollection" as const,
  features: (ps ?? []).map((p, i) => ({
    type: "Feature" as const,
    properties: { stopId: ids?.[i] ?? "" },
    geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
  })),
});

function elOnibus(numero: string, cor: string) {
  const el = document.createElement("div");
  el.className = "onibus-mk";
  el.innerHTML = `<div class="rot"><span class="seta"></span></div><div class="corpo"><svg viewBox="0 0 24 24"><path d="M5 4h14a2 2 0 012 2v10a2 2 0 01-2 2v2h-3v-2H8v2H5v-2a2 2 0 01-2-2V6a2 2 0 012-2zm0 3v5h14V7z"/></svg></div><span class="num"></span>`;
  el.style.setProperty("--cor", cor);
  (el.querySelector(".num") as HTMLElement).textContent = numero;
  return el;
}

function elRotulo(texto: string, classe: string) {
  const el = document.createElement("div");
  el.className = `rotulo-mk ${classe}`;
  el.textContent = texto;
  return el;
}

/** Interpolates a marker to its new position over `ms`, turning the arrow to the heading. */
function moverSuave(m: Marker, para: Ponto, ms = 1200) {
  const de = m.getLngLat();
  const dx = para.lon - de.lng;
  const dy = para.lat - de.lat;
  if (Math.abs(dx) + Math.abs(dy) > 1e-6) {
    const ang = (Math.atan2(dx * Math.cos((para.lat * Math.PI) / 180), dy) * 180) / Math.PI;
    const rot = m.getElement().querySelector(".rot") as HTMLElement | null;
    if (rot) rot.style.transform = `rotate(${ang}deg)`;
  }
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || Math.abs(dx) + Math.abs(dy) > 0.02) {
    m.setLngLat([para.lon, para.lat]);
    return;
  }
  const t0 = performance.now();
  const passo = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    m.setLngLat([de.lng + dx * k, de.lat + dy * k]);
    if (k < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

export function Mapa(p: PropsMapa) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaML | null>(null);
  const onibus = useRef(new Map<string, Marker>());
  const extras = useRef<Marker[]>([]);
  const enquadrado = useRef(false);
  const [pronto, setPronto] = useState(false);
  const [semMapa, setSemMapa] = useState(false);
  const [modo, setModo] = useState<ModoCamera>("auto");
  const modoRef = useRef<ModoCamera>("auto");
  useEffect(() => {
    modoRef.current = modo;
  }, [modo]);
  const aoTocar = useRef(p.onPonto);
  // Fallback for light GTFS colors: dark brand green, the same in both themes (the basemap is always light).
  const cor = corNoMapa(p.cor) ?? cssVar("--apoio", "darkgreen");

  useEffect(() => {
    aoTocar.current = p.onPonto;
  }, [p.onPonto]);

  useEffect(() => {
    if (!caixa.current) return;
    if (!webglDisponivel()) {
      void Promise.resolve().then(() => setSemMapa(true));
      return;
    }
    let m: MapaML;
    try {
      m = new maplibregl.Map({
        container: caixa.current,
        style: ESTILO,
        center: p.seguir ? [p.seguir.lon, p.seguir.lat] : p.enquadrar?.[0] ? [p.enquadrar[0].lon, p.enquadrar[0].lat] : CENTRO,
        zoom: 15,
        pitch: p.tresD ? 55 : 0,
        attributionControl: { compact: true },
        // Keep the map on Rio: zooming far out showed a tilted view of half the state.
        // 9 so the trip overview (#164) fits a cross-city trip on a phone; maxBounds still keeps Rio.
      minZoom: 9,
        maxBounds: [
          [-44.1, -23.25],
          [-42.9, -22.6],
        ],
      });
    } catch {
      void Promise.resolve().then(() => setSemMapa(true));
      return;
    }
    mapa.current = m;
    // A move with an originalEvent came from the person (drag, wheel, pinch,
    // rotate); our own easeTo/fitBounds have none. From then on, stop following.
    m.on("movestart", (e) => {
      if ((e as { originalEvent?: unknown }).originalEvent) setModo("livre");
    });
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(caixa.current);
    m.on("load", () => {
      // 3D buildings half transparent: the line and the walking path stay visible behind them.
      for (const l of m.getStyle().layers ?? []) {
        if (l.type === "fill-extrusion") m.setPaintProperty(l.id, "fill-extrusion-opacity", 0.45);
      }
      // The basemap is always light: use the dark brand green in both themes.
      const texto = cssVar("--apoio", "darkgreen");
      m.addSource("percorrido", { type: "geojson", data: linhaGeo(undefined) });
      m.addSource("tracado", { type: "geojson", data: linhaGeo(undefined) });
      m.addSource("ape", { type: "geojson", data: linhaGeo(undefined) });
      m.addSource("trajeto", { type: "geojson", data: linhaGeo(undefined) });
      m.addSource("passado", { type: "geojson", data: linhaGeo(undefined) });
      m.addSource("proximos", { type: "geojson", data: multiGeo(undefined) });
      m.addSource("paradas", { type: "geojson", data: pontosGeo(undefined) });
      // Rest of the line, outside the trip: dark gray, readable but clearly secondary.
      m.addLayer({ id: "percorrido", type: "line", source: "percorrido", paint: { "line-color": cssVar("--mapa-resto", "gray"), "line-width": 4, "line-opacity": 0.75 }, layout: { "line-cap": "round", "line-join": "round" } });
      // Next legs of the trip (transfers): dashed red over a white casing.
      m.addLayer({ id: "proximos-borda", type: "line", source: "proximos", paint: { "line-color": "white", "line-width": 9, "line-opacity": 0.9 }, layout: { "line-cap": "round", "line-join": "round" } });
      m.addLayer({ id: "proximos", type: "line", source: "proximos", paint: { "line-color": cssVar("--mapa-trajeto", "red"), "line-width": 5, "line-dasharray": [1.6, 1.2] }, layout: { "line-join": "round" } });
      m.addLayer({ id: "tracado-borda", type: "line", source: "tracado", paint: { "line-color": cssVar("--surface", "white"), "line-width": 10 }, layout: { "line-cap": "round", "line-join": "round" } });
      m.addLayer({ id: "tracado", type: "line", source: "tracado", paint: { "line-color": cor, "line-width": 6 }, layout: { "line-cap": "round", "line-join": "round" } });
      // The ride itself: strong trip color over a white casing, so the useful stretch stands out from the rest of the line.
      // Already ridden: green, so the trip "fills in" as the bus moves.
      m.addLayer({ id: "passado-borda", type: "line", source: "passado", paint: { "line-color": "white", "line-width": 12 }, layout: { "line-cap": "round", "line-join": "round" } });
      m.addLayer({ id: "passado", type: "line", source: "passado", paint: { "line-color": cssVar("--mapa-passado", "green"), "line-width": 7 }, layout: { "line-cap": "round", "line-join": "round" } });
      m.addLayer({ id: "trajeto-borda", type: "line", source: "trajeto", paint: { "line-color": "white", "line-width": 12 }, layout: { "line-cap": "round", "line-join": "round" } });
      m.addLayer({ id: "trajeto", type: "line", source: "trajeto", paint: { "line-color": cssVar("--mapa-trajeto", "red"), "line-width": 7 }, layout: { "line-cap": "round", "line-join": "round" } });
      // Walking: the basemap is always light, so a dark dotted line over a white casing
      // (--on-esmeralda is dark in both themes; --text is off-white in the dark theme).
      m.addLayer({ id: "ape-borda", type: "line", source: "ape", paint: { "line-color": "white", "line-width": 9, "line-opacity": 0.95 }, layout: { "line-cap": "round", "line-join": "round" } });
      m.addLayer({ id: "ape", type: "line", source: "ape", paint: { "line-color": cssVar("--on-esmeralda", "black"), "line-width": 5, "line-dasharray": [0.1, 1.7] }, layout: { "line-cap": "round", "line-join": "round" } });
      m.addLayer({ id: "paradas", type: "circle", source: "paradas", paint: { "circle-radius": 4.5, "circle-color": cssVar("--surface", "white"), "circle-stroke-color": cor, "circle-stroke-width": 2.5 } });
      m.addSource("pontos", { type: "geojson", data: pontosGeo(undefined) });
      m.addLayer({
        id: "pontos",
        type: "circle",
        source: "pontos",
        paint: {
          "circle-radius": 9,
          "circle-color": cssVar("--surface", "white"),
          "circle-stroke-color": texto,
          "circle-stroke-width": 3,
        },
      });
      for (const camada of ["pontos", "paradas"]) {
        m.on("click", camada, (e) => {
          const id = e.features?.[0]?.properties?.stopId as string | undefined;
          if (id) aoTocar.current?.(id);
        });
        m.on("mouseenter", camada, () => (m.getCanvas().style.cursor = "pointer"));
        m.on("mouseleave", camada, () => (m.getCanvas().style.cursor = ""));
      }
      setPronto(true);
    });
    const ons = onibus.current;
    return () => {
      ro.disconnect();
      ons.forEach((mk) => mk.remove());
      ons.clear();
      m.remove();
      mapa.current = null;
    };
    // The map is created once; props are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Line, walking path, stops.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    (m.getSource("tracado") as GeoJSONSource).setData(linhaGeo(p.tracado));
    (m.getSource("percorrido") as GeoJSONSource).setData(linhaGeo(p.percorrido));
    (m.getSource("ape") as GeoJSONSource).setData(linhaGeo(p.aPe));
    (m.getSource("trajeto") as GeoJSONSource).setData(linhaGeo(p.trajeto));
    (m.getSource("passado") as GeoJSONSource).setData(linhaGeo(p.passado));
    (m.getSource("proximos") as GeoJSONSource).setData(multiGeo(p.proximos));
    (m.getSource("paradas") as GeoJSONSource).setData(pontosGeo(p.paradas, p.paradasIds));
    (m.getSource("pontos") as GeoJSONSource).setData(pontosGeo(p.pontos, p.pontos?.map((x) => x.stopId)));
    m.setPaintProperty("tracado", "line-color", cor);
    m.setPaintProperty("paradas", "circle-stroke-color", cor);
  }, [pronto, p.tracado, p.percorrido, p.trajeto, p.passado, p.proximos, p.aPe, p.paradas, p.paradasIds, p.pontos, cor]);

  // Boarding / alighting / user markers.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    extras.current.forEach((x) => x.remove());
    extras.current = [];
    if (p.embarque) {
      const el = document.createElement("div");
      el.className = "embarque-mk";
      extras.current.push(new maplibregl.Marker({ element: el }).setLngLat([p.embarque.lon, p.embarque.lat]).addTo(m));
      extras.current.push(new maplibregl.Marker({ element: elRotulo(p.embarque.nome, ""), anchor: "bottom", offset: [0, -16] }).setLngLat([p.embarque.lon, p.embarque.lat]).addTo(m));
    }
    if (p.desembarque) {
      const el = document.createElement("div");
      el.className = "desembarque-mk";
      extras.current.push(new maplibregl.Marker({ element: el }).setLngLat([p.desembarque.lon, p.desembarque.lat]).addTo(m));
      extras.current.push(new maplibregl.Marker({ element: elRotulo(p.desembarque.nome, ""), anchor: "bottom", offset: [0, -14] }).setLngLat([p.desembarque.lon, p.desembarque.lat]).addTo(m));
    }
    if (p.usuario) {
      const el = document.createElement("div");
      el.className = "usuario-mk";
      const rotulo = document.createElement("span");
      rotulo.className = "voce";
      rotulo.textContent = p.rotuloUsuario ?? "Você";
      el.appendChild(rotulo);
      extras.current.push(new maplibregl.Marker({ element: el }).setLngLat([p.usuario.lon, p.usuario.lat]).addTo(m));
    }
  }, [pronto, p.embarque, p.desembarque, p.usuario, p.rotuloUsuario]);

  // Buses: create, move smoothly, remove.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    const vistos = new Set<string>();
    for (const o of p.onibus ?? []) {
      vistos.add(o.id);
      let mk = onibus.current.get(o.id);
      if (!mk) {
        mk = new maplibregl.Marker({ element: elOnibus(p.numeroLinha ?? "", cor) }).setLngLat([o.lon, o.lat]).addTo(m);
        onibus.current.set(o.id, mk);
      } else if (p.semAnimacao) mk.setLngLat([o.lon, o.lat]);
      else moverSuave(mk, o);
      const el = mk.getElement();
      if (o.rotulo) {
        el.setAttribute("aria-label", o.rotulo);
        el.title = o.rotulo;
        const popup = mk.getPopup();
        if (popup) popup.setText(o.rotulo);
        else mk.setPopup(new maplibregl.Popup().setText(o.rotulo));
      }
      el.classList.toggle("destaque", !!o.destaque);
      el.classList.toggle("mudo", !!o.mudo);
      el.style.zIndex = o.destaque ? "3" : "1";
    }
    for (const [id, mk] of onibus.current) if (!vistos.has(id)) {
      mk.remove();
      onibus.current.delete(id);
    }
  }, [pronto, p.onibus, p.numeroLinha, p.semAnimacao, cor]);

  // Framing: fit once to what matters, then follow the bus gently.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    // Side padding leaves room for the stop labels drawn above markers.
    const pad = { top: 140, left: 90, right: 90, bottom: (p.margemInferior ?? 0) + 40 };
    const pts = (p.enquadrar ?? []).filter(Boolean);
    // The person moved the map or asked for the overview: never pull the camera back.
    if (enquadrado.current && modoRef.current !== "auto") return;
    if (!enquadrado.current && pts.length >= 2) {
      const b = new maplibregl.LngLatBounds();
      pts.forEach((x) => b.extend([x.lon, x.lat]));
      m.fitBounds(b, { padding: pad, maxZoom: 16.5, pitch: p.tresD ? 55 : 0, duration: 0 });
      enquadrado.current = true;
    } else if (p.seguir) {
      // Close enough to see the streets around the bus.
      m.easeTo({ center: [p.seguir.lon, p.seguir.lat], zoom: Math.max(m.getZoom(), 14.5), padding: pad, duration: 1200 });
    }
  }, [pronto, p.enquadrar, p.seguir, p.margemInferior, p.tresD]);

  // 3D tilt fades out as the person zooms out, so a city-wide view stays flat and readable.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    const inclinacao = () => (p.tresD ? Math.max(0, Math.min(55, (m.getZoom() - 12.5) * 22)) : 0);
    m.easeTo({ pitch: inclinacao(), duration: 700 });
    const aoZoom = () => {
      if (Math.abs(m.getPitch() - inclinacao()) > 1) m.easeTo({ pitch: inclinacao(), duration: 300 });
    };
    m.on("zoomend", aoZoom);
    return () => {
      m.off("zoomend", aoZoom);
    };
  }, [pronto, p.tresD]);

  // Padding that keeps framed things clear of the overlays (top bar, labels, bottom sheet).
  const padding = () => ({ top: 140, left: 90, right: 90, bottom: (p.margemInferior ?? 0) + 40 });

  /** Back to the screen's own framing: follow the bus, else fit the scene again (#163). */
  function recentralizar() {
    const m = mapa.current;
    setModo("auto");
    if (!m) return;
    if (p.seguir) {
      m.easeTo({ center: [p.seguir.lon, p.seguir.lat], zoom: Math.max(m.getZoom(), 15), padding: padding(), duration: 800 });
      return;
    }
    const pts = (p.enquadrar ?? []).filter(Boolean);
    if (pts.length >= 2) {
      const b = new maplibregl.LngLatBounds();
      pts.forEach((x) => b.extend([x.lon, x.lat]));
      m.fitBounds(b, { padding: padding(), maxZoom: 16.5, pitch: p.tresD ? 55 : 0, duration: 800 });
    } else if (pts[0]) m.easeTo({ center: [pts[0].lon, pts[0].lat], zoom: 15.5, duration: 800 });
  }

  // Everything this trip draws: walk, ride, transfers, stops, the person and the bus.
  const geometriaDaViagem: [number, number][] = [
    ...(p.aPe ?? []),
    ...(p.tracado ?? []),
    ...(p.passado ?? []),
    ...(p.trajeto ?? []),
    ...(p.proximos ?? []).flat(),
    ...[p.usuario, p.embarque, p.desembarque, p.seguir].filter((x): x is Ponto => !!x).map((x): [number, number] => [x.lon, x.lat]),
  ];
  const temViagem = (p.trajeto?.length ?? 0) > 1 || (p.proximos?.length ?? 0) > 0 || (p.aPe?.length ?? 0) > 1;

  /** The whole trip in one view, flat, until "Recentralizar" (#164). */
  function visaoGeral() {
    const m = mapa.current;
    if (!m || geometriaDaViagem.length < 2) return;
    const b = new maplibregl.LngLatBounds();
    geometriaDaViagem.forEach((c) => b.extend(c));
    setModo("geral");
    // The bottom sheet is often taller than the declared margin: keep the whole trip
    // in the upper part of the map, at least 56% of its height clear at the bottom (the sheet covers about half).
    const alturaMapa = m.getContainer().clientHeight;
    const pad = { ...padding(), left: 40, right: 60, top: 150, bottom: Math.max((p.margemInferior ?? 0) + 40, Math.round(alturaMapa * 0.56)) };
    m.fitBounds(b, { padding: pad, maxZoom: 16, pitch: 0, bearing: 0, duration: 900 });
  }

  // MapLibre sets `position: relative` on its container, so the container fills
  // an absolute wrapper instead of being absolute itself.
  // Legend of what is drawn right now, so the colors read without explanation.
  const legenda = [
    p.usuario && { chave: "voce", el: <span className="ponto-voce" />, texto: p.rotuloUsuario ?? "Você" },
    (p.aPe?.length ?? 0) > 1 && { chave: "ape", el: <span className="traco ape" />, texto: "A pé" },
    ((p.trajeto?.length ?? 0) > 1 || (p.proximos?.length ?? 0) > 0) && { chave: "onibus", el: <span className="traco" />, texto: "De ônibus" },
    (p.passado?.length ?? 0) > 1 && { chave: "passado", el: <span className="traco passado" />, texto: "Já percorrido" },
  ].filter(Boolean) as { chave: string; el: React.ReactNode; texto: string }[];

  return (
    <div className="absolute inset-0 bg-surface-2">
      {!semMapa && legenda.length > 1 && (
        // Top-left, under the back button: the bottom sheet's real height varies, so the bottom is not safe.
        <div className="legenda-mapa pointer-events-none absolute left-3 top-[104px] z-10" aria-hidden>
          {legenda.map((l) => (
            <span key={l.chave} className="item">
              {l.el}
              {l.texto}
            </span>
          ))}
        </div>
      )}
      {!semMapa && pronto && (temViagem || modo !== "auto") && (
        // Top right, under the screen's top controls: the bottom sheet's real height varies, so the bottom is not safe.
        <div className="absolute right-3 z-10 flex flex-col items-end gap-2" style={{ top: p.topoControles ?? 104 }}>
          {temViagem && (
            <button
              type="button"
              onClick={() => (modo === "geral" ? recentralizar() : visaoGeral())}
              aria-pressed={modo === "geral"}
              aria-label="Visão geral da viagem"
              title="Visão geral da viagem"
              className="grid size-11 place-items-center rounded-full border border-surface-2 bg-surface text-text aria-pressed:bg-text aria-pressed:text-ink"
            >
              <IcVisaoGeral className="size-5" />
            </button>
          )}
          {modo !== "auto" && (
            <button
              type="button"
              onClick={recentralizar}
              className="flex items-center gap-1.5 rounded-pill border border-surface-2 bg-surface py-2 pl-3 pr-4 text-sm font-extrabold text-text"
            >
              <IcRecentralizar className="size-4" />
              Recentralizar
            </button>
          )}
        </div>
      )}
      {semMapa ? (
        <p role="status" className="grid h-full place-items-center p-6 text-center text-sm text-text-muted">
          {AVISO_SEM_MAPA}
        </p>
      ) : (
        <div ref={caixa} className="h-full w-full" aria-label="Mapa" role="img" />
      )}
    </div>
  );
}
