import type { PontoApi, RespostaChegadas, RespostaLinha, RespostaRotas, ResultadoBuscaApi } from "@repo/shared";

export type Lugar = { nome: string; lat: number; lon: number; stopId?: string };

async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, { cache: "no-store", signal });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { erro?: string }).erro ?? "Não conseguimos falar com o servidor");
  return j as T;
}

export const buscarPontos = (q: string, signal?: AbortSignal) =>
  get<{ resultados: ResultadoBuscaApi[] }>(`/api/pontos/busca?q=${encodeURIComponent(q)}`, signal).then((r) => r.resultados);

const lugarParam = (l: Lugar) => (l.stopId ? l.stopId : `${l.lat},${l.lon}`);

export const buscarRotas = (de: Lugar, para: Lugar) =>
  get<RespostaRotas>(`/api/rotas?de=${encodeURIComponent(lugarParam(de))}&para=${encodeURIComponent(lugarParam(para))}`);

export const buscarChegadas = (stopId: string, uso: "embarque" | "desembarque" = "embarque") =>
  get<RespostaChegadas>(`/api/pontos/${encodeURIComponent(stopId)}/chegadas${uso === "desembarque" ? "?uso=desembarque" : ""}`);

export const buscarLinha = (shapeId: string) => get<RespostaLinha>(`/api/linhas/${encodeURIComponent(shapeId)}`);

export type Relogio = { fonte?: "demonstracao" | "ao_vivo"; gtfsVersao?: string | null; revisao?: number; contextoId?: string; instante: string; agoraReal: string; velocidade: number; pausado: boolean; janela: { inicio: string; fim: string } };
export const buscarRelogio = () => get<Relogio>("/api/replay/relogio");

/** Stops near a place, nearest first (#58). */
export const buscarPontosProximos = (l: { lat: number; lon: number }, raio = 600) =>
  get<{ pontos: PontoApi[] }>(`/api/pontos?lat=${l.lat}&lon=${l.lon}&raio=${raio}`).then((r) => r.pontos);

/** Walking path along the streets (#84); `fonte: "reta"` when the street router was unavailable. */
export type Caminhada = { coords: [number, number][]; distM: number; duracaoS: number; fonte: "ruas" | "reta" };
export const buscarCaminhada = (de: { lat: number; lon: number }, para: { lat: number; lon: number }) =>
  get<Caminhada>(`/api/caminhada?de=${de.lat},${de.lon}&para=${para.lat},${para.lon}`);
