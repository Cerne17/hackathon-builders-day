import type { DecisaoPassada, Evento, TriagemDados } from "../triagem/tipos";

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
    async decisoesPassadas(tipo, limite) {
      chamadas.push(`decisoesPassadas:${tipo}`);
      return DECISOES.filter((d) => d.tipo === tipo).slice(0, limite);
    },
  };
}
