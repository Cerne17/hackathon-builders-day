import { GPS_MUDO_S, type ChegadaApi, type RespostaLinha } from "@repo/shared";

/** Tracking requires the identified bus, its fresh GPS and its own destination ETA. */
export function localizarOnibusEmbarcado(
  idVeiculo: string | null,
  shapeId: string,
  chegadas: ChegadaApi[],
  linha: RespostaLinha | null,
) {
  if (!idVeiculo || linha?.shapeId !== shapeId) return null;
  const veiculo = linha.veiculos.find((v) => v.idVeiculo === idVeiculo && !v.gpsMudo && v.idadeS <= GPS_MUDO_S);
  const chegada = chegadas.find((c) => c.idVeiculo === idVeiculo && c.shapeId === shapeId && !c.gpsMudo && c.idadeGpsS <= GPS_MUDO_S && c.minutos !== null && c.paradasRestantes !== null);
  return veiculo && chegada ? { veiculo, chegada } : null;
}
