import { type Db, eq, posicoesReplay, relogioSimulado, sql } from "@repo/db";
import { type EstadoRelogio, type Janela, JANELA_PADRAO, instanteSimulado, limitarNaJanela, relogioPadrao } from "@repo/gps";

/** The window is read from the data at most this often per server instance. */
const JANELA_CACHE_MS = 60_000;
let janelaEmCache: { janela: Janela; lidaEm: number } | undefined;

/**
 * Replay window of the data that is loaded: any day of the week, any hours.
 * Snapshots are taken at the end of each minute, so the window starts one
 * minute before the first one (as with a clock opening at 10:00 whose first
 * GPS minute is shown at 10:01). Falls back to the event's main case when the
 * replay table is still empty.
 */
export async function janelaDoReplay(db: Db, agora = Date.now()): Promise<Janela> {
  if (janelaEmCache && agora - janelaEmCache.lidaEm < JANELA_CACHE_MS) return janelaEmCache.janela;
  const [r] = await db
    .select({
      primeiro: sql<Date | string | null>`min(${posicoesReplay.instante})`,
      ultimo: sql<Date | string | null>`max(${posicoesReplay.instante})`,
    })
    .from(posicoesReplay);
  const janela =
    r?.primeiro && r.ultimo
      ? { inicio: new Date(r.primeiro).getTime() - 60_000, fim: new Date(r.ultimo).getTime() }
      : JANELA_PADRAO;
  janelaEmCache = { janela, lidaEm: agora };
  return janela;
}

/** Forgets the cached window (tests, or right after loading a new GPS file). */
export function esquecerJanela() {
  janelaEmCache = undefined;
}

/** Reads the shared simulated clock; falls back to the default when the row is missing. */
export async function lerRelogio(db: Db, janela: Janela): Promise<EstadoRelogio> {
  const [r] = await db.select().from(relogioSimulado).where(eq(relogioSimulado.id, 1)).limit(1);
  if (!r) return relogioPadrao(janela);
  return {
    instanteBase: r.instanteBase.getTime(),
    ancoraReal: r.ancoraReal.getTime(),
    velocidade: r.velocidade,
    pausado: r.pausado,
  };
}

export async function gravarRelogio(db: Db, e: EstadoRelogio) {
  const valores = {
    instanteBase: new Date(e.instanteBase),
    ancoraReal: new Date(e.ancoraReal),
    velocidade: e.velocidade,
    pausado: e.pausado,
  };
  await db
    .insert(relogioSimulado)
    .values({ id: 1, ...valores })
    .onConflictDoUpdate({ target: relogioSimulado.id, set: valores });
}

/** JSON shape returned to the screens: they keep ticking locally from `agoraReal`. */
export function relogioParaJson(e: EstadoRelogio, janela: Janela, agora = Date.now()) {
  return {
    instante: new Date(instanteSimulado(e, janela, agora)).toISOString(),
    agoraReal: new Date(agora).toISOString(),
    velocidade: e.velocidade,
    pausado: e.pausado,
    janela: {
      inicio: new Date(janela.inicio).toISOString(),
      fim: new Date(janela.fim).toISOString(),
    },
  };
}

/**
 * Resolve once at the request boundary, then pass T to domain functions.
 * Screens omit t and share the operator clock; validated t is reserved for
 * explicit historical queries and reproducible tests (no clock read for t).
 */
export async function instanteDaConsulta(db: Db, t?: string): Promise<number> {
  const janela = await janelaDoReplay(db);
  if (t !== undefined) {
    const instante = Date.parse(t);
    if (!Number.isFinite(instante)) throw new Error("Instante de consulta inválido");
    return limitarNaJanela(janela, instante);
  }
  return instanteSimulado(await lerRelogio(db, janela), janela);
}
