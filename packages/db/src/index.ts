import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export * from "./schema";
// Query operators, re-exported so every package uses this package's drizzle-orm.
export { and, asc, desc, eq, gt, gte, inArray, lt, lte, or, sql } from "drizzle-orm";
export { intervaloPlanejado, linhasDoPonto, pontosDoTracado, pontosProximos } from "./gtfs";
export { arquivosDeChegadas, calcularTrechos } from "./calcular-trechos";
export { type FonteTempo, MIN_N_FAIXA, MIN_N_TODAS, type TempoTrecho, faixaDoMinuto, resolverTempos, temposDoTracado } from "./trechos";

/**
 * Creates a Drizzle client over Neon's HTTP driver: no connection pool to
 * manage, works in Vercel Functions. Call it inside a request, not at import
 * time, so builds without DATABASE_URL still succeed.
 */
export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set. Run `vercel env pull` in apps/web.");
  return drizzle(neon(url), { schema });
}

export type Db = ReturnType<typeof createDb>;
