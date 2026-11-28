import { resumirHistorico } from "../monitor/ferramentas";
import type { MemoriaLinha, MonitorDados, PosicaoReplay } from "../monitor/tipos";
import type { DecisaoPassada, Evento, RelatoPassageiro, TriagemDados } from "../triagem/tipos";

/** Events shaped like docs/evento/mobilidade/modelos/modelo-eventos.csv (invented examples). */
export const EVENTOS: Evento[] = [
  {
    idEvento: "ev-0001",
    detectadoEm: "2026-01-03T14:08:40Z",
    tipo: "buraco",
    servico: "371",
    idVeiculo: null,
    stopId: "4124O00003C0",
    descricao: "Intervalo de 31 min no ponto Albano, sentido Praça Seca. A mediana da última hora é 9 min.",
    evidencia: "passagens de SA-00412 às 13:37:10Z e de SA-01877 às 14:08:22Z neste ponto",
    confianca: 0.72,
    modeloDetector: "regra-intervalo-v1",
  },
  {
    idEvento: "ev-0003",
    detectadoEm: "2026-01-03T14:02:00Z",
    tipo: "desvio",
    servico: "371",
    idVeiculo: "SA-00087",
    stopId: null,
    descricao: "Veículo a mais de 300 m do traçado n2a4 por 4 minutos seguidos.",
    evidencia: "16 registros de SA-00087 entre 13:58:01Z e 14:02:00Z",
    confianca: 0.55,
    modeloDetector: "distancia-ao-shape-v2",
  },
];

export const DECISOES: DecisaoPassada[] = [
  { tipo: "buraco", servico: "483", recomendacao: "avisar", decisaoHumana: "aceitou", textoFinal: "Linha 483 com intervalo maior que o normal." },
];

/** Invented passenger reports on line 371 before ev-0001. */
export const RELATOS: (RelatoPassageiro & { servico: string })[] = [
  { servico: "371", tipo: "nao_passou", stopId: "P-ALBANO", instante: "2026-01-03T14:05:00Z", texto: "Esperando há 30 min" },
  { servico: "371", tipo: "nao_passou", stopId: "P-ALBANO", instante: "2026-01-03T14:06:30Z", texto: null },
  { servico: "629", tipo: "tiroteio", stopId: "P-OUTRO", instante: "2026-01-03T14:00:00Z", texto: null },
];

export function dadosEmMemoria(): TriagemDados & { chamadas: string[] } {
  const chamadas: string[] = [];
  return {
    chamadas,
    async buscarEvento(id) {
      chamadas.push(`buscarEvento:${id}`);
      return EVENTOS.find((e) => e.idEvento === id) ?? null;
    },
    async eventosRecentesDaLinha(servico, antesDe, limite) {
      chamadas.push(`eventosRecentesDaLinha:${servico}`);
      return EVENTOS.filter((e) => e.servico === servico && e.detectadoEm < antesDe).slice(0, limite);
    },
    async relatosDePassageiros(servico, antesDe, limite) {
      chamadas.push(`relatosDePassageiros:${servico}`);
      return RELATOS.filter((r) => r.servico === servico && r.instante < antesDe)
        .sort((a, b) => b.instante.localeCompare(a.instante))
        .slice(0, limite)
        .map(({ servico: _s, ...r }) => r);
    },
    async decisoesPassadas(tipo, limite) {
      chamadas.push(`decisoesPassadas:${tipo}`);
      return DECISOES.filter((d) => d.tipo === tipo).slice(0, limite);
    },
  };
}

const T0 = Date.parse("2026-01-03T13:01:00Z");
const PARADO_DESDE = 55; // 13:56Z
const minuto = (i: number) => new Date(T0 + i * 60_000).toISOString();

/**
 * Replay rows for line 371, 13:01Z to 14:10Z (invented). SA-00087 (event
 * ev-0003, detected 14:02Z) runs at 20 km/h until 13:56Z, then sits still
 * with its GPS quiet; SA-00100 and SA-00101 keep moving nearby.
 */
export const POSICOES: PosicaoReplay[] = Array.from({ length: 70 }, (_, i) => {
  const parado = i >= PARADO_DESDE;
  const lerEm = parado ? minuto(PARADO_DESDE) : minuto(i);
  return [
    {
      instante: minuto(i),
      idVeiculo: "SA-00087",
      servico: "371",
      sentido: "0",
      shapeId: "n2a4",
      latitude: -22.9 + Math.min(i, PARADO_DESDE) * 0.001,
      longitude: -43.35,
      velocidade: parado ? 0 : 20,
      registradoEm: lerEm,
      idadeS: (Date.parse(minuto(i)) - Date.parse(lerEm)) / 1000,
    },
    ...["SA-00100", "SA-00101"].map((id, k) => ({
      instante: minuto(i),
      idVeiculo: id,
      servico: "371",
      sentido: "0",
      shapeId: "n2a4",
      latitude: -22.9 + i * 0.001 - (k + 1) * 0.01,
      longitude: -43.35,
      velocidade: 22,
      registradoEm: minuto(i),
      idadeS: 0,
    })),
  ];
}).flat();

/**
 * GTFS polylines ([lon, lat]). n2a4 runs north along lon -43.346, about 400 m
 * east of where SA-00087 drives (lon -43.35): the desvio of ev-0003.
 */
export const TRACADOS: Record<string, [number, number][]> = {
  n2a4: [
    [-43.346, -23.0],
    [-43.346, -22.8],
  ],
};

/** What the triage and the operator did with earlier events (by id). */
const DESFECHOS: Record<string, Pick<MemoriaLinha, "recomendacao" | "confiancaTriagem" | "decisaoHumana">> = {
  "ev-0003": { recomendacao: "nao_avisar", confiancaTriagem: 0.4, decisaoHumana: "aceitou" },
};

const entre = (iso: string, desde: string, ate: string) =>
  Date.parse(iso) >= Date.parse(desde) && Date.parse(iso) <= Date.parse(ate);

/** In-memory data for the Monitor and the triage, recording every call. */
export function dadosMonitorEmMemoria(): MonitorDados & TriagemDados & { chamadas: string[] } {
  const triagem = dadosEmMemoria();
  const chamadas = triagem.chamadas;
  return {
    ...triagem,
    chamadas,
    async posicoesDoVeiculo(id, desde, ate) {
      chamadas.push(`posicoesDoVeiculo:${id}`);
      return POSICOES.filter((p) => p.idVeiculo === id && entre(p.instante, desde, ate));
    },
    async posicoesDaLinha(servico, desde, ate) {
      chamadas.push(`posicoesDaLinha:${servico}`);
      return POSICOES.filter((p) => p.servico === servico && entre(p.instante, desde, ate));
    },
    async historicoDoTrecho(servico, shapeId, desde, ate) {
      chamadas.push(`historicoDoTrecho:${servico}`);
      return resumirHistorico(
        POSICOES.filter((p) => p.servico === servico && entre(p.instante, desde, ate)),
        shapeId,
        desde,
        ate,
      );
    },
    async tracado(shapeId) {
      chamadas.push(`tracado:${shapeId}`);
      return TRACADOS[shapeId] ?? null;
    },
    async memoriaDaLinha(servico, antesDe, limite) {
      chamadas.push(`memoriaDaLinha:${servico}`);
      return EVENTOS.filter((e) => e.servico === servico && Date.parse(e.detectadoEm) < Date.parse(antesDe))
        .sort((a, b) => Date.parse(b.detectadoEm) - Date.parse(a.detectadoEm))
        .slice(0, limite)
        .map((e) => ({
          idEvento: e.idEvento,
          detectadoEm: e.detectadoEm,
          tipo: e.tipo,
          idVeiculo: e.idVeiculo,
          stopId: e.stopId,
          descricao: e.descricao,
          confianca: e.confianca,
          ...(DESFECHOS[e.idEvento] ?? { recomendacao: null, confiancaTriagem: null, decisaoHumana: null }),
        }));
    },
  };
}
