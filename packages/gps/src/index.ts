// Browser/edge-safe exports only. File reading (`lerArquivoGps`) is imported
// from "@repo/gps/ler" by offline scripts, so Next.js never bundles child_process.
export * from "./tipos";
export { LIMITES, criarLimpador, dentroDoMunicipio, distanciaM, type Limpador } from "./limpeza";
export { projetar, type PontoTracado } from "./geo";
export { contagemDeVinculos, motivoVinculoInvalido, type TracadoGps } from "./tracado";
export { IDADE_MAXIMA_MS, criarReplay, minutoDoInstante, type PosicaoNoInstante, type Snapshot } from "./replay";
export {
  JANELA_PADRAO,
  type ComandoRelogio,
  type EstadoRelogio,
  type Janela,
  comandar,
  instanteSimulado,
  limitarNaJanela,
  relogioPadrao,
} from "./relogio";
