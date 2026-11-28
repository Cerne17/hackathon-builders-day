/**
 * Contract for the signed-in passenger's own data (#22, ADR 0008): favorite
 * stops and lines, and the history of routes looked up.
 */
import { z } from "zod";

/** How many past routes the account keeps and shows. */
export const LIMITE_HISTORICO = 20;
/** Upper bound on favorites per account, so one account cannot grow the table without limit. */
export const LIMITE_FAVORITOS = 50;

export const tipoFavorito = z.enum(["ponto", "linha"]);
export type TipoFavorito = z.infer<typeof tipoFavorito>;

/**
 * stop_id for a stop; for a line, the shape_id of the direction the passenger
 * starred (older favorites hold the line number, e.g. "371"; alerts accept
 * both). Same charset the other APIs accept.
 */
const ref = z.string().trim().min(1).max(64).regex(/^[\w.-]+$/, "referência inválida");

export const novoFavorito = z.object({
  tipo: tipoFavorito,
  ref,
  rotulo: z.string().trim().min(1).max(120),
});

export const removerFavorito = z.object({ tipo: tipoFavorito, ref });

export const favorito = z.object({
  id: z.string(),
  tipo: tipoFavorito,
  ref: z.string(),
  rotulo: z.string(),
  criadoEm: z.string(),
});
export type FavoritoApi = z.infer<typeof favorito>;

export const respostaFavoritos = z.object({ favoritos: z.array(favorito) });

/** `de` / `para` exactly as sent to /api/rotas: "lat,lon" or a stop_id. */
export const trajeto = z.object({
  id: z.string(),
  de: z.string(),
  para: z.string(),
  /** Readable names: the stop name for a stop_id, "Local no mapa" for coordinates. */
  deRotulo: z.string(),
  paraRotulo: z.string(),
  consultadoEm: z.string(),
});
export type TrajetoApi = z.infer<typeof trajeto>;

export const respostaHistorico = z.object({ trajetos: z.array(trajeto) });
