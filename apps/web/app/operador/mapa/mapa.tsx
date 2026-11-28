"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { type GeoJSONSource, Map as MapaLibre } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { CamadasDoMapa } from "@/lib/mapa-operador";
import { AVISO_SEM_MAPA, temWebGL } from "@/lib/webgl";

/** Free vector basemap, no key (OpenFreeMap). */
const ESTILO = "https://tiles.openfreemap.org/styles/positron";
const CENTRO_RIO: [number, number] = [-43.2, -22.91];
const ATUALIZAR_MS = 30_000;

type Rede = {
  linhas: { shapeId: string; linha: string; destino: string | null; coords: [number, number][] }[];
  pontos: { stopId: string; nome: string; lat: number; lon: number }[];
};
type Relogio = { instante: string; janela: { inicio: string; fim: string } };
type Camada = "linhas" | "pontos" | "veiculos" | "lentos" | "falta";

const NOMES: Record<Camada, string> = {
  veiculos: "Ônibus (replay)",
  lentos: "Lentidão dos ônibus por trecho",
  falta: "Falta de serviço por ponto",
  linhas: "Linhas",
  pontos: "Pontos",
};
const CAMADAS_MAPA: Record<Camada, string[]> = {
  linhas: ["linhas"],
  pontos: ["pontos"],
  veiculos: ["veiculos"],
  lentos: ["lentos"],
  falta: ["falta"],
};

/** Brand tokens read at runtime, so the map follows `@repo/brand` (no raw hex here). */
const cor = (token: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
const hora = (s: string) =>
  new Date(s).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

type Dados = Extract<Parameters<GeoJSONSource["setData"]>[0], { type: "FeatureCollection" }>;
type Feicao = Dados["features"][number];
const fc = (features: Feicao[]): Dados => ({ type: "FeatureCollection", features });
const ponto = (lon: number, lat: number, properties: Record<string, unknown>): Feicao => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [lon, lat] },
  properties,
});

export function MapaOperador() {
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaLibre | null>(null);
  const [pronto, setPronto] = useState(false);
  const [relogio, setRelogio] = useState<Relogio>();
  /** Selected instant (ms); undefined = follow the shared simulated clock. */
  const [t, setT] = useState<number>();
  const [dados, setDados] = useState<CamadasDoMapa>();
  const [erro, setErro] = useState<string>();
  const [semMapa, setSemMapa] = useState(false);
  const [visiveis, setVisiveis] = useState<Record<Camada, boolean>>({
    veiculos: true,
    lentos: true,
    falta: true,
    linhas: false,
    pontos: false,
  });
  const [selecionado, setSelecionado] = useState<string>();

  // Map + static network layer, once.
  useEffect(() => {
    if (!div.current) return;
    let m: MapaLibre;
    try {
      if (!temWebGL()) throw new Error("sem WebGL");
      m = new MapaLibre({ container: div.current, style: ESTILO, center: CENTRO_RIO, zoom: 11 });
    } catch {
      // No map (#102): the layer counts, incidents and longest waits on the side still work.
      void Promise.resolve().then(() => setSemMapa(true));
      return;
    }
    mapa.current = m;
    m.on("load", async () => {
      const vazio = fc([]);
      for (const id of ["linhas", "pontos", "veiculos", "lentos", "falta", "incidentes"])
        m.addSource(id, { type: "geojson", data: vazio });
      m.addLayer({ id: "linhas", type: "line", source: "linhas", paint: { "line-color": cor("text-muted"), "line-width": 1, "line-opacity": 0.35 } });
      m.addLayer({
        id: "pontos",
        type: "circle",
        source: "pontos",
        minzoom: 13,
        paint: { "circle-radius": 2.5, "circle-color": cor("text-muted") },
      });
      m.addLayer({
        id: "lentos",
        type: "line",
        source: "lentos",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": cor("alerta"),
          "line-width": ["interpolate", ["linear"], ["get", "razao"], 1.3, 3, 3, 8],
          "line-opacity": 0.85,
        },
      });
      m.addLayer({
        id: "falta",
        type: "circle",
        source: "falta",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "razao"], 2, 5, 6, 11],
          "circle-color": cor("info"),
          "circle-opacity": 0.35,
          "circle-stroke-color": cor("info"),
          "circle-stroke-width": 1.5,
        },
      });
      m.addLayer({
        id: "veiculos",
        type: "circle",
        source: "veiculos",
        paint: {
          "circle-radius": 3.5,
          "circle-color": ["case", ["get", "gpsMudo"], cor("surface"), cor("profundo")],
          "circle-stroke-color": cor("profundo"),
          "circle-stroke-width": 1,
        },
      });
      m.addLayer({
        id: "incidentes",
        type: "circle",
        source: "incidentes",
        paint: {
          "circle-radius": ["case", ["get", "selecionado"], 11, 7],
          "circle-color": ["case", ["get", "selecionado"], cor("esmeralda"), cor("apoio")],
          "circle-stroke-color": cor("on-profundo"),
          "circle-stroke-width": 2,
        },
      });
      setPronto(true);

      const r = await fetch("/api/operador/mapa/rede").catch(() => null);
      if (!r?.ok) return setErro("Não foi possível carregar as linhas e os pontos.");
      const rede = (await r.json()) as Rede;
      (m.getSource("linhas") as GeoJSONSource).setData(
        fc(rede.linhas.map((l) => ({ type: "Feature", geometry: { type: "LineString", coordinates: l.coords }, properties: { linha: l.linha } }))),
      );
      (m.getSource("pontos") as GeoJSONSource).setData(fc(rede.pontos.map((p) => ponto(p.lon, p.lat, { nome: p.nome }))));
    });
    return () => {
      m.remove();
      mapa.current = null;
    };
  }, []);

  useEffect(() => {
    fetch("/api/replay/relogio")
      .then((r) => (r.ok ? (r.json() as Promise<Relogio>) : null))
      .then((r) => r && setRelogio(r))
      .catch(() => {});
  }, []);

  // Dynamic layers at the selected instant; refresh while following the clock.
  useEffect(() => {
    let ativo = true;
    const carregar = async () => {
      const q = t === undefined ? "" : `?t=${new Date(t).toISOString()}`;
      const r = await fetch(`/api/operador/mapa${q}`).catch(() => null);
      if (!ativo) return;
      if (!r?.ok) return setErro("Não foi possível carregar as camadas do instante.");
      setErro(undefined);
      setDados((await r.json()) as CamadasDoMapa);
    };
    carregar();
    const id = t === undefined ? setInterval(carregar, ATUALIZAR_MS) : undefined;
    return () => {
      ativo = false;
      if (id) clearInterval(id);
    };
  }, [t]);

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m || !dados) return;
    (m.getSource("veiculos") as GeoJSONSource).setData(
      fc(dados.veiculos.map((v) => ponto(v.lon, v.lat, { servico: v.servico, gpsMudo: v.gpsMudo }))),
    );
    (m.getSource("lentos") as GeoJSONSource).setData(
      fc(
        dados.lentos
          .filter((l) => l.coords.length >= 2)
          .map((l) => ({ type: "Feature", geometry: { type: "LineString", coordinates: l.coords }, properties: { razao: l.razao } })),
      ),
    );
    (m.getSource("falta") as GeoJSONSource).setData(
      fc(dados.faltaServico.map((p) => ponto(p.lon, p.lat, { razao: Math.min(p.razao, 6), nome: p.nome }))),
    );
    (m.getSource("incidentes") as GeoJSONSource).setData(
      fc(dados.incidentes.map((i) => ponto(i.lon, i.lat, { id: i.id, selecionado: i.id === selecionado }))),
    );
  }, [pronto, dados, selecionado]);

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    for (const c of Object.keys(CAMADAS_MAPA) as Camada[])
      for (const id of CAMADAS_MAPA[c]) m.setLayoutProperty(id, "visibility", visiveis[c] ? "visible" : "none");
  }, [pronto, visiveis]);

  function centralizar(id: string) {
    const i = dados?.incidentes.find((x) => x.id === id);
    if (!i) return;
    setSelecionado(id);
    mapa.current?.flyTo({ center: [i.lon, i.lat], zoom: 15 });
  }

  const inicio = relogio ? Date.parse(relogio.janela.inicio) + 60_000 : undefined;
  const fim = relogio ? Date.parse(relogio.janela.fim) : undefined;
  const atual = dados ? Date.parse(dados.instante) : undefined;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1fr_22rem] gap-4">
      <div className="relative min-h-[24rem] overflow-hidden rounded-md border border-surface-2">
        {/* maplibre-gl.css makes its container `position: relative`: keep it inside an absolute wrapper. */}
        <div className="absolute inset-0">
          <div ref={div} className="h-full w-full" aria-label="Mapa da operação" />
        </div>
        {semMapa && (
          <p role="status" className="absolute inset-x-6 top-6 rounded-md border border-surface-2 bg-surface p-3 text-sm text-text-muted">
            {AVISO_SEM_MAPA} As camadas, os incidentes e os pontos com maior espera seguem na lateral.
          </p>
        )}
      </div>
      <aside className="flex min-h-0 flex-col gap-5 overflow-y-auto">
        <section className="grid gap-2 rounded-md border border-surface-2 bg-surface p-4">
          <h2 className="text-sm font-bold">Horário do replay (sábado, 10h–11h10)</h2>
          <p className="font-mono text-2xl font-medium">{dados ? hora(dados.instante) : "—"}</p>
          {inicio !== undefined && fim !== undefined && (
            <input
              type="range"
              min={inicio}
              max={fim}
              step={60_000}
              value={t ?? atual ?? inicio}
              onChange={(e) => setT(Number(e.target.value))}
              aria-label="Escolher horário"
            />
          )}
          <button
            type="button"
            onClick={() => setT(undefined)}
            disabled={t === undefined}
            className="w-fit text-sm font-semibold text-verde underline disabled:text-text-muted disabled:no-underline"
          >
            {t === undefined ? "Seguindo o relógio simulado" : "Voltar ao relógio simulado"}
          </button>
        </section>

        <section className="grid gap-2">
          <h2 className="text-sm font-bold">Camadas</h2>
          {(Object.keys(NOMES) as Camada[]).map((c) => (
            <label key={c} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={visiveis[c]} onChange={(e) => setVisiveis({ ...visiveis, [c]: e.target.checked })} />
              {NOMES[c]}
              {dados && c === "lentos" && <span className="text-text-muted">({dados.lentos.length})</span>}
              {dados && c === "falta" && <span className="text-text-muted">({dados.faltaServico.length})</span>}
              {dados && c === "veiculos" && <span className="text-text-muted">({dados.veiculos.length})</span>}
            </label>
          ))}
          <p className="text-xs text-text-muted">
            Lentidão: tempo dos ônibus no trecho ÷ mediana do histórico, a partir de 1,3×. Falta de serviço: espera
            estimada de 2 intervalos planejados ou mais. Só dados de ônibus; não é trânsito geral nem demanda.
          </p>
        </section>

        <section className="grid gap-2">
          <h2 className="text-sm font-bold">Incidentes abertos</h2>
          {dados?.incidentes.length === 0 && <p className="text-sm text-text-muted">Nenhum incidente aberto.</p>}
          <ol className="grid gap-2">
            {dados?.incidentes.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => centralizar(i.id)}
                  aria-current={i.id === selecionado}
                  className={`grid w-full gap-0.5 rounded-md border p-3 text-left text-sm ${
                    i.id === selecionado ? "border-text bg-surface" : "border-surface-2"
                  }`}
                >
                  <span className="font-semibold">Linha {i.servicos.join(", ")}</span>
                  <span className="text-xs text-text-muted">
                    {i.local} · prioridade {i.prioridade.toFixed(1)}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        {dados && dados.faltaServico.length > 0 && (
          <section className="grid gap-2">
            <h2 className="text-sm font-bold">Pontos com maior espera</h2>
            <ol className="grid gap-1 text-sm">
              {dados.faltaServico.slice(0, 8).map((p) => (
                <li key={p.stopId}>
                  <button type="button" className="text-left" onClick={() => mapa.current?.flyTo({ center: [p.lon, p.lat], zoom: 15 })}>
                    <span className="font-semibold">{p.nome}</span>{" "}
                    <span className="text-text-muted">
                      {p.linhas
                        .slice(0, 3)
                        .map((l) => `${l.linha}: ${l.esperaMin} min (intervalo ${l.intervaloMin})`)
                        .join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        )}

        {erro && (
          <p role="alert" className="text-sm text-alerta">
            {erro}
          </p>
        )}
      </aside>
    </div>
  );
}
