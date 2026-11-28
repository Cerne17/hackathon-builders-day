"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { type GeoJSONSource, Map as MapaLibre, Popup } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { descreverJanela } from "@/lib/janela-texto";
import { useRelogioSimulado } from "@/lib/relogio-cliente";
import { type Coord, type Tracado, indexarTracados, planejarMovimento, prepararTracado } from "@/lib/trajeto-onibus";
import { AVISO_SEM_MAPA, webglDisponivel } from "@/lib/webgl";
import type { CamadasDoMapa } from "@/lib/mapa-operador";
import { ALERTA, Icone, imagemDoIcone, ONIBUS } from "./icones";

/** Free vector basemap, no key (OpenFreeMap). */
const ESTILO = "https://tiles.openfreemap.org/styles/positron";
const CENTRO_RIO: [number, number] = [-43.2, -22.91];
/** Also refresh within the same simulated minute (incident decisions), e.g. while paused. */
const ATUALIZAR_MS = 30_000;
const MINUTO = 60_000;
/** Redraw rate of the moving buses while they glide between two readings. */
const QUADRO_MS = 100;
/** A glide lasts the simulated time between the bus's two GPS readings, within these bounds. */
const GLIDE_MIN_MS = MINUTO;
const GLIDE_MAX_MS = 3 * MINUTO;

type Rede = {
  linhas: { shapeId: string; linha: string; destino: string | null; coords: [number, number][] }[];
  pontos: { stopId: string; nome: string; lat: number; lon: number }[];
};
type Camada = "incidentes" | "linhas" | "pontos" | "veiculos" | "lentos" | "falta";

const NOMES: Record<Camada, string> = {
  incidentes: "Incidentes abertos",
  veiculos: "Ônibus (replay)",
  lentos: "Lentidão dos ônibus por trecho",
  falta: "Falta de serviço por ponto",
  linhas: "Linhas",
  pontos: "Pontos",
};
const CAMADAS_MAPA: Record<Camada, string[]> = {
  incidentes: ["incidentes"],
  linhas: ["linhas"],
  pontos: ["pontos"],
  veiculos: ["veiculos"],
  lentos: ["lentos"],
  falta: ["falta"],
};

/** Color ramps (value → brand token): intensity is shown by color, not by size. */
const RAMPA_LENTO: [number, string][] = [
  [1.3, "mapa-lento-1"],
  [2, "mapa-lento-2"],
  [3, "mapa-lento-3"],
];
const RAMPA_FALTA: [number, string][] = [
  [2, "mapa-falta-1"],
  [4, "mapa-falta-2"],
  [6, "mapa-falta-3"],
];
const LEGENDA: Partial<Record<Camada, { rampa: [number, string][]; rotulo: (v: number) => string }>> = {
  lentos: { rampa: RAMPA_LENTO, rotulo: (v) => `${v.toLocaleString("pt-BR")}×` },
  falta: { rampa: RAMPA_FALTA, rotulo: (v) => `${v} int.` },
};
const COR_CAMADA: Partial<Record<Camada, string>> = {
  lentos: "mapa-lento-3",
  falta: "mapa-falta-2",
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

/** A bus's glide between two readings, timed in simulated ms. */
type Movimento = {
  para: Coord;
  caminho: ((k: number) => Coord) | null;
  inicio: number;
  duracao: number;
  /** Simulated time of the GPS reading `para` comes from. */
  lido: number;
  shapeId: string | null;
  props: Record<string, unknown>;
};

function posicaoEm(m: Movimento, agora: number): Coord {
  if (!m.caminho || m.duracao <= 0) return m.para;
  return m.caminho(Math.min(1, Math.max(0, (agora - m.inicio) / m.duracao)));
}

/** The simulated instant right now, from the last clock read (ticks between reads). */
function agoraSimulado(r: ReturnType<typeof useRelogioSimulado>) {
  if (!r) return undefined;
  const decorrido = r.pausado ? 0 : Math.max(0, Date.now() - r.recebidoEm) * r.velocidade;
  return Math.min(Date.parse(r.janela.fim), Date.parse(r.instante) + decorrido);
}

export function MapaOperador() {
  const relogio = useRelogioSimulado();
  return <MapaNoContexto key={relogio?.contextoId ?? "carregando"} relogio={relogio} />;
}
function MapaNoContexto({ relogio }: { relogio: ReturnType<typeof useRelogioSimulado> }) {
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaLibre | null>(null);
  const [pronto, setPronto] = useState(false);
  const [semMapa, setSemMapa] = useState(false);
  /** Selected instant (ms); undefined = follow the shared simulated clock. */
  const [t, setT] = useState<number>();
  const [dados, setDados] = useState<CamadasDoMapa>();
  const [erro, setErro] = useState<string>();
  const [visiveis, setVisiveis] = useState<Record<Camada, boolean>>({
    incidentes: true,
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
      if (!webglDisponivel()) throw new Error("sem WebGL");
      m = new MapaLibre({ container: div.current, style: ESTILO, center: CENTRO_RIO, zoom: 11 });
    } catch {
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
      // Intensity is color, not size: fixed thin marks keep the map readable,
      // and each layer has its own hue family so they never read as each other.
      const porZoom = (z11: number, z15: number) => ["interpolate", ["linear"], ["zoom"], 11, z11, 15, z15];
      m.addLayer({
        id: "lentos",
        type: "line",
        source: "lentos",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": ["interpolate", ["linear"], ["get", "razao"], ...RAMPA_LENTO.flatMap(([v, t]) => [v, cor(t)])],
          "line-width": porZoom(2.5, 5) as never,
          "line-opacity": 0.9,
        },
      });
      // Icons: the map basemap is always light, so the light parts use --on-profundo (same in both themes).
      const claro = cor("on-profundo");
      m.addImage("onibus", imagemDoIcone(ONIBUS, { base: cor("mapa-onibus"), contraste: claro, borda: claro }), { pixelRatio: 2 });
      m.addImage("onibus-mudo", imagemDoIcone(ONIBUS, { base: cor("text-muted"), contraste: claro, borda: claro }), { pixelRatio: 2 });
      m.addImage("incidente", imagemDoIcone(ALERTA, { base: cor("apoio"), contraste: claro, borda: claro }), { pixelRatio: 2 });
      m.addImage("incidente-selecionado", imagemDoIcone(ALERTA, { base: cor("esmeralda"), contraste: cor("profundo"), borda: claro }), {
        pixelRatio: 2,
      });
      m.addLayer({
        id: "veiculos",
        type: "symbol",
        source: "veiculos",
        layout: {
          "icon-image": ["case", ["get", "gpsMudo"], "onibus-mudo", "onibus"],
          "icon-size": porZoom(0.45, 0.85) as never,
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "text-field": ["case", ["==", ["get", "modal"], "brt"], "BRT", ""],
          "text-size": 10,
          "text-offset": [0, 1.5],
        },
        paint: { "icon-opacity": 0.9, "text-color": cor("text") },
      });
      m.addLayer({
        id: "falta",
        type: "circle",
        source: "falta",
        paint: {
          "circle-radius": porZoom(3.5, 6) as never,
          "circle-color": ["interpolate", ["linear"], ["get", "razao"], ...RAMPA_FALTA.flatMap(([v, t]) => [v, cor(t)])],
          "circle-stroke-color": cor("on-profundo"),
          "circle-stroke-width": 1,
        },
      });
      m.addLayer({
        id: "incidentes",
        type: "symbol",
        source: "incidentes",
        layout: {
          "icon-image": ["case", ["get", "selecionado"], "incidente-selecionado", "incidente"],
          "icon-size": ["case", ["get", "selecionado"], 1.4, 1],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "symbol-sort-key": ["case", ["get", "selecionado"], 1, 0],
        },
      });
      m.on("click", "veiculos", e => {
        const p = e.features?.[0]?.properties;
        if (!p) return;
        const observado = new Date(String(p.registradoEm)).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" });
        new Popup().setLngLat(e.lngLat).setText(`${p.modal === "brt" ? "BRT" : "Ônibus"} · Linha ${p.servico ?? "não identificada"} · ${p.idVeiculo} · GPS ${observado} (há ${Math.round(Number(p.idadeS))} s)${p.gpsMudo ? " · posição antiga" : ""}${p.vinculo === "ok" ? "" : " · sem trajeto validado, sem previsão"}`).addTo(m);
      });
      m.on("mouseenter", "veiculos", () => { m.getCanvas().style.cursor = "pointer"; });
      m.on("mouseleave", "veiculos", () => { m.getCanvas().style.cursor = ""; });
      setPronto(true);

      const r = await fetch("/api/operador/mapa/rede").catch(() => null);
      if (!r?.ok) return setErro("Não foi possível carregar as linhas e os pontos.");
      const rede = (await r.json()) as Rede;
      tracados.current = new Map(rede.linhas.filter((l) => l.coords.length >= 2).map((l) => [l.shapeId, prepararTracado(l.coords)]));
      indice.current = indexarTracados(tracados.current.values());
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

  // The replay has one snapshot per simulated minute: following the clock,
  // load the layers whenever that minute changes (any speed, pause, jump).
  const primeiroMinuto = relogio ? Date.parse(relogio.janela.inicio) + MINUTO : undefined;
  const alvo =
    t ?? (relogio && primeiroMinuto !== undefined ? Math.max(primeiroMinuto, Math.floor(relogio.ms / MINUTO) * MINUTO) : undefined);
  const [recarga, setRecarga] = useState(0);
  useEffect(() => {
    if (t !== undefined) return;
    const id = setInterval(() => setRecarga((n) => n + 1), ATUALIZAR_MS);
    return () => clearInterval(id);
  }, [t]);

  // One request at a time; while one is in flight, only the latest target waits.
  // At high speeds a minute passes faster than a request, so none is aborted.
  const carregando = useRef(false);
  const proximo = useRef<string | undefined>(undefined);
  // Following the clock, the server resolves T (ADR 0007); `alvo` only triggers the load.
  const consulta = t === undefined || relogio?.fonte === "ao_vivo" ? "" : `?t=${new Date(t).toISOString()}`;
  const alvoAtual = useRef(alvo);
  useEffect(() => {
    alvoAtual.current = alvo;
  }, [alvo]);
  useEffect(() => {
    if (alvo === undefined) return;
    proximo.current = consulta;
    if (carregando.current) return;
    carregando.current = true;
    void (async () => {
      let atrasos = 0;
      while (proximo.current !== undefined) {
        const q = proximo.current;
        proximo.current = undefined;
        const r = await fetch(`/api/operador/mapa${q}`, { cache: "no-store" }).catch(() => null);
        if (!r?.ok) {
          setErro("Não foi possível carregar as camadas do instante.");
          continue;
        }
        setErro(undefined);
        const d = (await r.json()) as CamadasDoMapa;
        setDados(d);
        // The local tick can turn the minute slightly before the server's clock:
        // ask again shortly instead of waiting a whole minute behind.
        const alvo = alvoAtual.current;
        if (q === "" && proximo.current === undefined && alvo !== undefined && Date.parse(d.instante) < alvo && atrasos++ < 3) {
          await new Promise((ok) => setTimeout(ok, 1000));
          proximo.current ??= "";
        }
      }
      carregando.current = false;
    })();
  }, [alvo, consulta, recarga]);

  // Each bus moves from where it is drawn to its new reading along its line's
  // shape (or jumps, when the move cannot be drawn on the street), over the
  // simulated time between its two readings: GPS reports every ~75 s, so a
  // per-minute glide would stop and rush. Progress follows the simulated
  // clock, so pausing freezes the buses and the speed setting applies.
  const relogioAtual = useRef(relogio);
  useEffect(() => {
    relogioAtual.current = relogio;
  }, [relogio]);
  const seguindo = useRef(t === undefined);
  useEffect(() => {
    seguindo.current = t === undefined;
  }, [t]);
  const tracados = useRef(new Map<string, Tracado>());
  const indice = useRef<ReturnType<typeof indexarTracados> | undefined>(undefined);
  const frota = useRef<CamadasDoMapa["veiculos"]>([]);
  useEffect(() => {
    if (dados) frota.current = dados.veiculos;
  }, [dados]);
  const movimentos = useRef(new Map<string, Movimento>());
  const minutoDesenhado = useRef<number | undefined>(undefined);
  const mudouFrota = useRef(false);
  // Keyed by the snapshot's minute: a refresh of the same minute changes nothing.
  const instanteFrota = dados?.instante;
  useEffect(() => {
    if (!pronto || !instanteFrota) return;
    const instante = Date.parse(instanteFrota);
    const minuto = Math.floor(instante / MINUTO);
    const consecutivo = minutoDesenhado.current !== undefined && minuto - minutoDesenhado.current === 1;
    minutoDesenhado.current = minuto;
    const animar = consecutivo && seguindo.current && relogioAtual.current?.fonte !== "ao_vivo";
    const agora = agoraSimulado(relogioAtual.current) ?? instante;
    const tracado = (shapeId: string | null | undefined) => (shapeId ? tracados.current.get(shapeId) : undefined);
    // The bus's own shape, its previous one, then any line passing by both readings.
    const candidatos = function* (de: Coord, para: Coord, shapeId: string | null, anterior?: string | null) {
      yield tracado(shapeId);
      if (anterior !== shapeId) yield tracado(anterior);
      yield* indice.current?.entre(de, para) ?? [];
    };
    const novos = new Map<string, Movimento>();
    for (const v of frota.current) {
      const lido = instante - v.idadeS * 1000;
      const ant = movimentos.current.get(v.idVeiculo);
      const props = { servico: v.servico, gpsMudo: v.gpsMudo, idVeiculo: v.idVeiculo, modal: v.modal, idadeS: v.idadeS, registradoEm: v.registradoEm, vinculo: v.vinculo };
      // Same reading as before: keep the glide that is already under way.
      if (ant && ant.lido === lido) {
        novos.set(v.idVeiculo, { ...ant, props });
        continue;
      }
      const para: Coord = [v.lon, v.lat];
      const de = ant && animar ? posicaoEm(ant, agora) : undefined;
      const caminho = de ? planejarMovimento(de, para, candidatos(de, para, v.shapeId, ant?.shapeId)) : null;
      const duracao = caminho && ant ? Math.min(GLIDE_MAX_MS, Math.max(GLIDE_MIN_MS, lido - ant.lido)) : 0;
      novos.set(v.idVeiculo, { para, caminho, inicio: agora, duracao, lido, shapeId: v.shapeId, props });
    }
    movimentos.current = novos;
    mudouFrota.current = true;
  }, [pronto, instanteFrota]);

  // One drawing loop: redraws at most every QUADRO_MS, and only while some bus
  // is moving in simulated time or the fleet just changed.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    const fonte = m.getSource("veiculos") as GeoJSONSource;
    let quadro = 0;
    let ultimo = -Infinity;
    let ultimoSim: number | undefined;
    let emMovimento = false;
    const desenhar = (agoraReal: number) => {
      quadro = requestAnimationFrame(desenhar);
      if (agoraReal - ultimo < QUADRO_MS) return;
      const sim = agoraSimulado(relogioAtual.current);
      if (!mudouFrota.current && !(emMovimento && sim !== ultimoSim)) return;
      ultimo = agoraReal;
      ultimoSim = sim;
      mudouFrota.current = false;
      emMovimento = false;
      const feicoes: Feicao[] = [];
      for (const mov of movimentos.current.values()) {
        const pos = sim === undefined ? mov.para : posicaoEm(mov, sim);
        if (mov.caminho && sim !== undefined && sim < mov.inicio + mov.duracao) emMovimento = true;
        feicoes.push(ponto(pos[0], pos[1], mov.props));
      }
      fonte.setData(fc(feicoes));
    };
    quadro = requestAnimationFrame(desenhar);
    return () => cancelAnimationFrame(quadro);
  }, [pronto]);

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m || !dados) return;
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

  const inicio = primeiroMinuto;
  const fim = relogio ? Date.parse(relogio.janela.fim) : undefined;
  const atual = dados ? Date.parse(dados.instante) : undefined;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1fr_22rem] gap-4">
      {semMapa ? (
        <p role="status" className="grid min-h-[24rem] place-items-center rounded-md border border-surface-2 p-6 text-center text-sm text-text-muted">
          {AVISO_SEM_MAPA}
        </p>
      ) : (
        <div ref={div} className="min-h-[24rem] overflow-hidden rounded-md border border-surface-2" aria-label="Mapa da operação" />
      )}
      <aside className="flex min-h-0 flex-col gap-5 overflow-y-auto">
        <section className="grid gap-2 rounded-md border border-surface-2 bg-surface p-4">
          <h2 className="text-sm font-bold">
            {relogio?.fonte === "ao_vivo" ? "Operação ao vivo · SMTR" : "Horário do replay"}{relogio && relogio.fonte !== "ao_vivo" && ` (${descreverJanela(Date.parse(relogio.janela.inicio), Date.parse(relogio.janela.fim))})`}
          </h2>
          <p className="font-mono text-2xl font-medium">{dados ? hora(dados.instante) : "—"}</p>
          {relogio?.fonte !== "ao_vivo" && inicio !== undefined && fim !== undefined && (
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
          {relogio?.fonte === "ao_vivo" && <p className="text-xs text-text-muted">Lentidão e falta de serviço aguardam validação da cobertura ao vivo.</p>}
          {(Object.keys(NOMES) as Camada[]).map((c) => {
            if (relogio?.fonte === "ao_vivo" && (c === "lentos" || c === "falta")) return null;
            const legenda = LEGENDA[c];
            return (
            <div key={c} className="grid gap-1">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={visiveis[c]} onChange={(e) => setVisiveis({ ...visiveis, [c]: e.target.checked })} />
                {c === "veiculos" && <Icone forma={ONIBUS} base="mapa-onibus" contraste="on-profundo" className="size-4 shrink-0" />}
                {c === "incidentes" && <Icone forma={ALERTA} base="apoio" contraste="on-profundo" className="size-4 shrink-0" />}
                {COR_CAMADA[c] && (
                  <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: `var(--${COR_CAMADA[c]})` }} />
                )}
                {c === "veiculos" && relogio?.fonte === "ao_vivo" ? "Ônibus e BRT · SMTR" : NOMES[c]}
                {dados && c === "lentos" && <span className="text-text-muted">({dados.lentos.length})</span>}
                {dados && c === "falta" && <span className="text-text-muted">({dados.faltaServico.length})</span>}
                {dados && c === "incidentes" && <span className="text-text-muted">({dados.incidentes.length})</span>}
                {dados && c === "veiculos" && <span className="text-text-muted">({dados.veiculos.length})</span>}
              </label>
              {legenda && visiveis[c] && (
                <div className="ml-6 flex items-center gap-3 text-xs text-text-muted">
                  {legenda.rampa.map(([v, t], i) => (
                    <span key={t} className="flex items-center gap-1">
                      <span aria-hidden className="h-2 w-5 rounded-sm" style={{ background: `var(--${t})` }} />
                      {legenda.rotulo(v)}
                      {i === legenda.rampa.length - 1 && "+"}
                    </span>
                  ))}
                </div>
              )}
            </div>
            );
          })}
          <p className="text-xs text-text-muted">
            {relogio?.fonte === "ao_vivo" ? "GPS cinza: posição antiga há mais de 120 s; retirado após 10 min. Toque no veículo para ver linha, identificação e horário. Ausência de GPS não indica viagem cancelada." : <>Lentidão: tempo dos ônibus no trecho ÷ mediana do histórico, a partir de 1,3×. Falta de serviço: espera
            estimada de 2 intervalos planejados ou mais. Ônibus cinza: GPS sem sinal. Só dados de ônibus; não é trânsito geral
            nem demanda.</>}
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
