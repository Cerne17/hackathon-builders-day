// Pure routing (ADR 0007). The Neon loader lives in "@repo/routing/carregar".
export {
  type Grafo,
  type GrafoPronto,
  Grade,
  type Ponto,
  RAIO_PE_M,
  type Tracado,
  VELOCIDADE_PE_MPS,
  type Vizinho,
  distanciaM,
  montarGrafo,
} from "./grafo";
export {
  type Coordenada,
  K_MAXIMO,
  K_PADRAO,
  type OpcoesRota,
  type Perna,
  type PernaOnibus,
  type PernaPe,
  type ResultadoRotas,
  type Rota,
  rotear,
  tempoAPeS,
} from "./rotear";
export { type PrecoPerna, type PrecoRota, TARIFA_PADRAO, precoDaRota, tarifaDaLinha } from "./tarifas";
