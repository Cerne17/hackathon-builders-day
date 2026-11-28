// Browser/edge-safe exports only. File reading (`lerArquivoGps`) is imported
// from "@repo/gps/ler" by offline scripts, so Next.js never bundles child_process.
export * from "./tipos";
export { LIMITES, criarLimpador, dentroDoMunicipio, distanciaM, type Limpador } from "./limpeza";
export { IDADE_MAXIMA_MS, criarReplay, minutoDoInstante, type PosicaoNoInstante, type Snapshot } from "./replay";
export {
  JANELA_SABADO_A,
  type ComandoRelogio,
  type EstadoRelogio,
  comandar,
  instanteSimulado,
  relogioPadrao,
} from "./relogio";
