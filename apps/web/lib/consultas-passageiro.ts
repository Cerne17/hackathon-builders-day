/**
 * Passenger queries shared by the HTTP APIs (#19) and the passenger trip agent
 * (#23), so both answer with exactly the same computation.
 */
import { type Db, eq, gtfsStops, intervaloPlanejado, linhasDoPonto } from "@repo/db";
import { preverChegada } from "@repo/eta";
import { type Coordenada, type GrafoPronto, type Perna, type PrecoRota, precoDaRota, rotear } from "@repo/routing";
import { carregarGrafo } from "@repo/routing/carregar";
import type { AlertaApi, ChegadaApi, ContextoOperacao, RotaApi, consultaRotas } from "@repo/shared";
import type { z } from "zod";
import { prepararEtaSmtr } from "./eta-smtr";
import { alertasPublicados, chegadasNoPonto, horaLocal, redeEta, trilhasRecentes } from "./passageiro";

/** Walk radius from the origin / to the destination (m). */
const RAIO_ACESSO_M = 600;
/** First-boarding stops that get a real-ETA wait (nearest first); the rest use headway ÷ 2. */
const MAX_PONTOS_ETA = 8;

export type Lugar = z.infer<typeof consultaRotas>["de"];

function coordenada(g: GrafoPronto, l: Lugar): Coordenada | null {
  if (l.tipo === "coordenada") return { lat: l.lat, lon: l.lon };
  const p = g.pontos.get(l.stopId);
  return p ? { lat: p.lat, lon: p.lon } : null;
}

export type ResultadoRotas = {
  maisRapida: RotaApi | null;
  menosBaldeacoes: RotaApi | null;
  alertas: AlertaApi[];
};

/**
 * Fastest and fewest-transfers routes at instant T (ADR 0007), with alerts on
 * their lines and stops. First boarding waits come from the real ETA.
 * Null when the origin or destination stop does not exist.
 */
export async function planejarRotas(
  db: Db,
  { de, para, contexto, k }: { de: Lugar; para: Lugar; contexto: ContextoOperacao; k?: number },
): Promise<ResultadoRotas | null> {
  const { fonte, instante: T, gtfsVersao } = contexto;
  const g = await carregarGrafo(db, horaLocal(T));
  const origem = coordenada(g, de);
  const destino = coordenada(g, para);
  if (!origem || !destino) return null;

  // Real ETA of each line at the stops near the origin (level 1 engine).
  const acesso = g.grade.proximos(origem.lat, origem.lon, RAIO_ACESSO_M).slice(0, MAX_PONTOS_ETA);
  const shapes = new Set<string>();
  for (const a of acesso) for (const { t } of g.passagens.get(a.stopId) ?? []) shapes.add(g.tracados[t].shapeId);
  const etaS = new Map<string, number>();
  const anotarEta = (shapeId: string, stopId: string, chegada: number) => {
    const chave = `${shapeId}|${stopId}`;
    const s = (chegada - T) / 1000;
    if (s < (etaS.get(chave) ?? Infinity)) etaS.set(chave, s);
  };
  if (fonte === "ao_vivo") {
    const preparado = await prepararEtaSmtr(db, contexto, [...shapes], horaLocal(T)).catch(() => null);
    if (preparado) {
      const rede = await redeEta(db, [...shapes]);
      for (const a of acesso) {
        for (const p of preparado.prever(rede, a.stopId, "embarque")) anotarEta(p.shapeId, a.stopId, p.chegada);
      }
    }
  } else {
    const [rede, trilhas] = await Promise.all([redeEta(db, [...shapes]), trilhasRecentes(db, [...shapes], contexto)]);
    for (const trilha of trilhas.values()) {
      for (const a of acesso) {
        const p = preverChegada(rede, trilha, a.stopId, T, { somenteEmbarque: true });
        if (p) anotarEta(p.shapeId, a.stopId, p.chegada);
      }
    }
  }

  const r = rotear(g, {
    origem,
    destino,
    k,
    raioAcessoM: RAIO_ACESSO_M,
    esperaInicial: (shapeId, stopId, chegadaS) => {
      const s = etaS.get(`${shapeId}|${stopId}`);
      // A bus that passes before the passenger gets there does not count.
      return s !== undefined && s >= chegadaS ? s - chegadaS : undefined;
    },
  });

  const servicos = new Set<string>();
  const stopIds = new Set<string>();
  for (const rota of [r.maisRapida, r.menosBaldeacoes])
    for (const p of rota?.pernas ?? [])
      if (p.tipo === "onibus") {
        servicos.add(p.linha);
        stopIds.add(p.paradas[0].stopId);
        stopIds.add(p.paradas.at(-1)!.stopId);
      }
  const alertas =
    servicos.size || stopIds.size ? await alertasPublicados(db, { fonte, gtfsVersao, servicos: [...servicos], stopIds: [...stopIds], T }) : [];
  return { maisRapida: comPreco(r.maisRapida), menosBaldeacoes: comPreco(r.menosBaldeacoes), alertas };
}

/** Adds the GTFS fare to a route: each bus leg with its boarding time from the start (#64). */
function comPreco<R extends { pernas: Perna[] }>(rota: R | null): (R & { preco: PrecoRota }) | null {
  if (!rota) return null;
  let t = 0;
  const onibus: { linha: string; embarqueS: number }[] = [];
  for (const p of rota.pernas) {
    if (p.tipo === "pe") t += p.duracaoS;
    else {
      t += p.esperaS;
      onibus.push({ linha: p.linha, embarqueS: t });
      t += p.viagemS;
    }
  }
  return { ...rota, preco: precoDaRota(onibus) };
}

/** Next buses at a stop at instant T, plus the lines that serve it. Null if the stop does not exist. */
export async function chegadasDoPonto(db: Db, stopId: string, contexto: ContextoOperacao, uso: "embarque" | "desembarque" = "embarque") {
  const { instante: T } = contexto;
  const [ponto] = await db
    .select({ stopId: gtfsStops.stopId, nome: gtfsStops.stopName, lat: gtfsStops.lat, lon: gtfsStops.lon })
    .from(gtfsStops)
    .where(eq(gtfsStops.stopId, stopId))
    .limit(1);
  if (!ponto) return null;

  const { dia, minutosDoDia } = horaLocal(T);
  const linhas = await linhasDoPonto(db, stopId);
  const unicas = [...new Map(linhas.map((l) => [l.shapeId, l])).values()];
  const [chegadas, intervalos] = await Promise.all([
    chegadasNoPonto(db, stopId, unicas.map((l) => l.shapeId), contexto, uso),
    Promise.all(unicas.map((l) => intervaloPlanejado(db, { shapeId: l.shapeId, dia, segundosDoDia: minutosDoDia * 60 }))),
  ]);
  return {
    fonte: contexto.fonte,
    ponto,
    linhas: unicas.map((l, i) => ({
      shapeId: l.shapeId,
      linha: l.linha,
      nome: l.nome,
      destino: l.destino,
      cor: l.cor,
      intervaloMin: intervalos[i] === null ? null : Math.round(intervalos[i]! / 60),
    })),
    chegadas: chegadas as ChegadaApi[],
  };
}

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Address words that do not identify a place (accents already stripped by `normalizar`). */
const GENERICAS = new Set([
  "rua", "avenida", "av", "estrada", "estr", "travessa", "tv", "alameda", "al", "largo", "rodovia", "numero", "no",
  "de", "da", "do", "das", "dos", "e",
]);

let indiceNomes: Promise<{ stopId: string; nome: string; lat: number; lon: number; chave: string }[]> | undefined;

/**
 * Finds stops by name, accent- and case-insensitive ("maracana" finds
 * "Maracanã"). All query words must appear; shorter names rank first.
 * The 7.7k stop names are cached per instance.
 */
export async function buscarPontosPorNome(db: Db, texto: string, limite = 8) {
  indiceNomes ??= db
    .select({ stopId: gtfsStops.stopId, nome: gtfsStops.stopName, lat: gtfsStops.lat, lon: gtfsStops.lon })
    .from(gtfsStops)
    .where(eq(gtfsStops.locationType, 0))
    .then((rows) => rows.map((r) => ({ ...r, chave: normalizar(r.nome) })));
  // Stop names rarely carry "Rua"/"Av." or a house number: drop those, so
  // "Rua Visconde de Pirajá 100" still finds the "Visconde de Pirajá" stops.
  const palavras = normalizar(texto)
    .split(" ")
    .filter((p) => p.length > 1 && !/\d/.test(p) && !GENERICAS.has(p));
  if (!palavras.length) return [];
  return (await indiceNomes)
    .filter((p) => palavras.every((w) => p.chave.includes(w)))
    .sort((a, b) => a.chave.length - b.chave.length)
    .slice(0, limite)
    .map((p) => ({ stopId: p.stopId, nome: p.nome, lat: p.lat, lon: p.lon }));
}
