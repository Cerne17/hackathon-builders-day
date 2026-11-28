// Browser/edge-safe exports only. File reading (`lerArquivoGps`) is imported
// from "@repo/gps/ler" by offline scripts, so Next.js never bundles child_process.
export * from "./tipos";
export { LIMITES, criarLimpador, dentroDoMunicipio, distanciaM, type Limpador } from "./limpeza";
export { projetar, type PontoTracado } from "./geo";
export { contagemDeVinculos, motivoVinculoInvalido, type MotivoVinculoInvalido, type TracadoGps } from "./tracado";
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
export { DESVIO_MAX_M } from "./tracado";
export {
  FEED_ANTIGO_MS,
  URL_FEED,
  lerFeedAoVivo,
  normalizarFeed,
  paraRegistroGps,
  type ErroFeed,
  type FonteAoVivo,
  type LeituraFeed,
  type MotivoDescarteAoVivo,
  type OpcoesLeitura,
  type PosicaoAoVivo,
} from "./realtime/feed";
export {
  catalogoDeLinhasGtfs,
  contagemVinculosAoVivo,
  criarIndiceGtfs,
  vincular,
  vincularTodos,
  type CatalogoGtfs,
  type ContagemVinculosAoVivo,
  type IndiceGtfs,
  type MotivoRecusa,
  type ViagemGtfs,
  type Vinculo,
} from "./realtime/vinculo";
export { FeedCorrompido, decodificarFeed, type FeedBruto } from "./realtime/protobuf";
