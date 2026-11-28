import { projetar, type PontoTracado } from "./geo";
import type { Posicao } from "./tipos";

export type TracadoGps = { linha: string; pontos: PontoTracado[] };
export type MotivoVinculoInvalido = "fora_do_gtfs" | "servico_incompativel" | "longe_do_tracado";

/** A position farther than this from its shape is not on that shape. */
export const DESVIO_MAX_M = 150;

/** Validate the reported shape without inventing a direction from nearby parallel lines. */
export function motivoVinculoInvalido(
  posicao: Pick<Posicao, "servico" | "lat" | "lon">,
  tracado: TracadoGps | undefined,
): MotivoVinculoInvalido | null {
  if (!tracado) return "fora_do_gtfs";
  if (posicao.servico?.trim() !== tracado.linha) return "servico_incompativel";
  if (projetar(tracado.pontos, posicao.lat, posicao.lon).desvioM > DESVIO_MAX_M) return "longe_do_tracado";
  return null;
}

export function contagemDeVinculos(): Record<MotivoVinculoInvalido, number> {
  return { fora_do_gtfs: 0, servico_incompativel: 0, longe_do_tracado: 0 };
}
