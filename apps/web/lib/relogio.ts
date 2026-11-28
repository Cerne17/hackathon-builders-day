import { type Db, eq, relogioSimulado } from "@repo/db";
import { type EstadoRelogio, JANELA_SABADO_A, instanteSimulado, relogioPadrao } from "@repo/gps";

/** Reads the shared simulated clock; falls back to the default when the row is missing. */
export async function lerRelogio(db: Db): Promise<EstadoRelogio> {
  const [r] = await db.select().from(relogioSimulado).where(eq(relogioSimulado.id, 1)).limit(1);
  if (!r) return relogioPadrao();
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
export function relogioParaJson(e: EstadoRelogio, agora = Date.now()) {
  return {
    instante: new Date(instanteSimulado(e, agora)).toISOString(),
    agoraReal: new Date(agora).toISOString(),
    velocidade: e.velocidade,
    pausado: e.pausado,
    janela: {
      inicio: new Date(JANELA_SABADO_A.inicio).toISOString(),
      fim: new Date(JANELA_SABADO_A.fim).toISOString(),
    },
  };
}

/**
 * Resolve once at the request boundary, then pass T to domain functions.
 * Screens omit t and share the operator clock; validated t is reserved for
 * explicit historical queries and reproducible tests. No database read for t.
 */
export async function instanteDaConsulta(db: Db, t?: string): Promise<number> {
  if (t !== undefined) {
    const instante = Date.parse(t);
    if (!Number.isFinite(instante)) throw new Error("Instante de consulta inválido");
    return Math.min(JANELA_SABADO_A.fim, Math.max(JANELA_SABADO_A.inicio, instante));
  }
  return instanteSimulado(await lerRelogio(db));
}
