// Browser/edge-safe exports only. File reading (GTFS zip, history) is imported
// from "@repo/detector/ler" by offline scripts.
export { LIMIARES, type Limiares } from "./limiares";
export { COLUNAS_EVENTOS, eventosParaCsv, idDoEvento, isoZ, type Evento, type TipoEvento } from "./evento";
export { dividirLinhaCsv, escaparCsv, lerCsv } from "./csv";
export { criarPolilinha, distanciaPlanaM, projetar, type Polilinha, type Projecao } from "./geo";
export {
  escolherViagens,
  intervaloPlanejadoS,
  montarGtfs,
  segundosDoHorario,
  segundosLocais,
  diaSemanaNoRio,
  servicosDoDia,
  type Frequencia,
  type Gtfs,
  type PontoNoTracado,
  type TabelasGtfs,
  type Tracado,
} from "./gtfs";
export { intervaloHistoricoS, montarReferencia, referenciaVazia, type Referencia } from "./referencia";
export * from "./regras";
export { criarDetector, type Detector, type OpcoesDetector } from "./detector";
export { AQUECIMENTO_MS, INTERVALO_MAX_COLETAS_MS, detectarAoVivo, type ColetaDetectorAoVivo } from "./ao-vivo";
