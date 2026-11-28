import { type Db, and, eq, posicoesReplay, relogioSimulado, sql } from "@repo/db";
import { type EstadoRelogio, type Janela, JANELA_PADRAO, limitarNaJanela, instanteSimulado, relogioPadrao } from "@repo/gps";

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
export async function lerRelogio(db: Db, janela: Janela = JANELA_PADRAO): Promise<EstadoRelogio & { fonte: "demonstracao" | "ao_vivo"; versaoGtfs: string; revisao: number }> {
  const [r] = await db.select().from(relogioSimulado).where(eq(relogioSimulado.id, 1)).limit(1);
  if (!r) return { ...relogioPadrao(janela), fonte: "demonstracao", versaoGtfs: "evento", revisao: 1 };
  return {
    fonte: r.fonte ?? "demonstracao", versaoGtfs: r.versaoGtfs ?? "evento", revisao: r.revisao ?? 1,
    instanteBase: r.instanteBase.getTime(),
    ancoraReal: r.ancoraReal.getTime(),
    velocidade: r.velocidade,
    pausado: r.pausado,
  };
}

export async function gravarRelogio(db: Db, e: EstadoRelogio, contexto?: Pick<import("@repo/shared").ContextoOperacao, "fonte" | "revisao">) {
  const valores = {
    instanteBase: new Date(e.instanteBase),
    ancoraReal: new Date(e.ancoraReal),
    velocidade: e.velocidade,
    pausado: e.pausado,
  };
  const alteradas = await db
    .insert(relogioSimulado)
    .values({ id: 1, ...valores })
    .onConflictDoUpdate({ target: relogioSimulado.id, set: valores, setWhere: contexto ? and(eq(relogioSimulado.fonte, contexto.fonte), eq(relogioSimulado.revisao, contexto.revisao)) : undefined }).returning({ id: relogioSimulado.id });
  return alteradas.length === 1;
}

/** JSON shape returned to the screens: they keep ticking locally from `agoraReal`. */
export function relogioParaJson(e: EstadoRelogio & { fonte?: "demonstracao" | "ao_vivo"; versaoGtfs?: string; revisao?: number }, janela: Janela = JANELA_PADRAO, agora = Date.now()) {
  const fonte = e.fonte ?? "demonstracao", versaoGtfs = e.versaoGtfs ?? "evento", revisao = e.revisao ?? 1;
  const aoVivo = fonte === "ao_vivo";
  return {
    fonte, versaoGtfs, revisao, contextoId: `${fonte}:${versaoGtfs}:${revisao}`,
    instante: new Date(aoVivo ? agora : instanteSimulado(e, janela, agora)).toISOString(),
    agoraReal: new Date(agora).toISOString(),
    velocidade: aoVivo ? 1 : e.velocidade,
    pausado: aoVivo ? false : e.pausado,
    janela: {
      inicio: new Date(aoVivo ? agora - 86400_000 : janela.inicio).toISOString(),
      fim: new Date(aoVivo ? agora + 86400_000 : janela.fim).toISOString(),
    },
  };
}

/**
 * Resolve once at the request boundary, then pass T to domain functions.
 * Screens omit t and share the operator clock; validated t is reserved for
 * explicit historical queries and reproducible tests. No database read for t.
 */
export async function instanteDaConsulta(db: Db, t?: string): Promise<number> {
  const janela = await janelaDoReplay(db);
  if (t !== undefined) {
    const instante = Date.parse(t);
    if (!Number.isFinite(instante)) throw new RangeError("Instante de consulta inválido");
    return limitarNaJanela(janela, instante);
  }
  return instanteSimulado(await lerRelogio(db, janela), janela);
}

/** Source and time are captured together once at the request boundary. */
export async function contextoDaConsulta(db: Db, t?: string, agora = Date.now()): Promise<import("@repo/shared").ContextoOperacao> {
  const e = await lerRelogio(db);
  const janela = e.fonte === "ao_vivo" ? JANELA_PADRAO : await janelaDoReplay(db, agora);
  if (e.fonte === "ao_vivo" && t !== undefined) throw new RangeError("Consulta histórica exige modo demonstração");
  const ms = t === undefined ? instanteSimulado(e, janela, agora) : Date.parse(t);
  if (!Number.isFinite(ms)) throw new RangeError("Instante de consulta inválido");
  return { fonte: e.fonte, versaoGtfs: e.versaoGtfs, revisao: e.revisao,
    instante: e.fonte === "ao_vivo" ? agora : limitarNaJanela(janela, ms) };
}

/** Reject a write made from a screen opened in another source/revision. */
export function validarContexto(req: Request, c: import("@repo/shared").ContextoOperacao) {
  const esperado = `${c.fonte}:${c.versaoGtfs}:${c.revisao}`;
  return req.headers.get("x-contexto-operacao") === esperado ? null : Response.json({ erro: "A fonte de dados mudou. Atualize a tela antes de continuar." }, { status: 409 });
}

/** HTTP variant: invalid client time produces 400, infrastructure errors propagate. */
export async function contextoHttp(db: Db, t?: string) {
  try { return await contextoDaConsulta(db, t); }
  catch (e) {
    if (e instanceof RangeError) return Response.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
