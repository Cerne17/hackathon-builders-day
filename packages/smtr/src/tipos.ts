import type { PontoTracado, Posicao } from "@repo/gps";

export type Modal = "onibus" | "brt";
export const FEEDS: Record<Modal, string> = {
  onibus: "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions",
  brt: "https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions",
};
export type Forma = { shapeId: string; routeId: string; directionId: number | null; linha: string; pontos: PontoTracado[] };
export type Viagem = { tripId: string; shapeId: string; routeId: string; directionId: number | null };
export type Catalogo = { versao: string; formas: Forma[]; viagens: Viagem[] };
export type Vinculo = "trip_id" | "linha_sentido" | "sem_tracado" | "ambiguo" | "incompativel" | "fora_tracado";
export type PosicaoSmtr = Posicao & {
  modal: Modal;
  idOriginal: string;
  routeId: string | null;
  tripId: string | null;
  directionId: number | null;
  publicadoEm: number;
  versaoGtfs: string;
  vinculo: Vinculo;
};
export type Snapshot = {
  modal: Modal;
  publicadoEm: number;
  recebidoEm: number;
  versaoGtfs: string;
  posicoes: PosicaoSmtr[];
  descartes: Record<string, number>;
};
export type EstadoFeed = {
  modal: Modal;
  versaoGtfs?: string;
  duracaoMs?: number;
  falhandoDesde?: number | null;
  descartes?: Record<string, number>;
  vinculos?: Record<string, number>;
  ultimaTentativa: number | null;
  ultimoSucesso: number | null;
  publicadoEm: number | null;
  proximaTentativa: number;
  falhas: number;
  erro: string | null;
  etag: string | null;
  modificadoEm: string | null;
  veiculos: number;
};
export function qualidade(estado: EstadoFeed | null, agora: number): "atual" | "antigo" | "indisponivel" {
  if (!estado?.publicadoEm || agora - estado.publicadoEm > 5 * 60_000) return "indisponivel";
  return estado.erro || agora - estado.publicadoEm > 90_000 ? "antigo" : "atual";
}
