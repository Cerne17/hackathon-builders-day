import { type Db, and, eq, posicoesReplay, relogioSimulado, sql } from "@repo/db";
import { type EstadoRelogio, type Janela, JANELA_PADRAO, instanteSimulado, limitarNaJanela, relogioPadrao } from "@repo/gps";
import { chaveContexto, type ContextoOperacao, type Fonte } from "@repo/shared";

/** The shared operation row: selected source plus the demo clock (ADR 0010). */
export type EstadoOperacao = EstadoRelogio & { fonte: Fonte; revisao?: number };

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

/** Reads the shared operation row; falls back to the paused demo clock when it is missing. */
export async function lerRelogio(db: Db, janela: () => Promise<Janela> | Janela): Promise<EstadoOperacao> {
  const [r] = await db.select().from(relogioSimulado).where(eq(relogioSimulado.id, 1)).limit(1);
  if (!r) return { ...relogioPadrao(await janela()), fonte: "demonstracao", revisao: 1 };
  return {
    fonte: r.fonte ?? "demonstracao", revisao: r.revisao ?? 1,
    instanteBase: r.instanteBase.getTime(),
    ancoraReal: r.ancoraReal.getTime(),
    velocidade: r.velocidade,
    pausado: r.pausado,
  };
}

export async function gravarRelogio(db: Db, e: EstadoOperacao, esperado: EstadoOperacao) {
  const valores = {
    fonte: e.fonte, revisao: e.revisao ?? 1,
    instanteBase: new Date(e.instanteBase),
    ancoraReal: new Date(e.ancoraReal),
    velocidade: e.velocidade,
    pausado: e.pausado,
  };
  const alteradas = await db
    .insert(relogioSimulado)
    .values({ id: 1, ...valores })
    .onConflictDoUpdate({ target: relogioSimulado.id, set: valores,
      setWhere: and(eq(relogioSimulado.fonte, esperado.fonte), eq(relogioSimulado.revisao, esperado.revisao ?? 1)) }).returning({ id: relogioSimulado.id });
  return alteradas.length === 1;
}

/**
 * Switches the source. Leaving the demo pauses its clock where it was, so coming
 * back resumes at the same instant instead of having run unseen. Demo data is
 * never touched: decisions and alerts stay with their own source.
 */
export function trocarFonte(e: EstadoOperacao, fonte: Fonte, janela: Janela, agora = Date.now()): EstadoOperacao {
  if (e.fonte === fonte) return e;
  if (fonte === "ao_vivo") return { ...e, fonte, revisao: (e.revisao ?? 1) + 1, instanteBase: instanteSimulado(e, janela, agora), ancoraReal: agora, pausado: true };
  return { ...e, fonte, revisao: (e.revisao ?? 1) + 1 };
}

/** JSON shape returned to the screens: they keep ticking locally from `agoraReal`. */
export function relogioParaJson(e: EstadoOperacao, janela: Janela, agora = Date.now()) {
  const aoVivo = e.fonte === "ao_vivo";
  const gtfsVersao = aoVivo ? process.env.SMTR_GTFS_VERSION ?? null : null, revisao = e.revisao ?? 1;
  return {
    fonte: e.fonte, gtfsVersao, revisao, contextoId: chaveContexto({ fonte: e.fonte, gtfsVersao, revisao }),
    instante: new Date(aoVivo ? agora : instanteSimulado(e, janela, agora)).toISOString(),
    agoraReal: new Date(agora).toISOString(),
    velocidade: aoVivo ? 1 : e.velocidade,
    pausado: aoVivo ? false : e.pausado,
    janela: {
      inicio: new Date(aoVivo ? agora - 86_400_000 : janela.inicio).toISOString(),
      fim: new Date(aoVivo ? agora + 86_400_000 : janela.fim).toISOString(),
    },
  };
}

/**
 * Resolve once at the request boundary, then pass the context to the domain
 * (ADR 0010). Screens omit t and share the operator's source and clock.
 * Demo: the shared clock, clamped to the replay window; validated t is for
 * explicit historical queries and reproducible tests. Live: current UTC, no
 * January clamp; t may look back but never ahead of now. A live source that
 * fails stays live and empty: it never falls back to the replay.
 */
export async function contextoDaConsulta(db: Db, t?: string, agora = Date.now()): Promise<ContextoOperacao> {
  const pedido = t === undefined ? undefined : Date.parse(t);
  if (pedido !== undefined && !Number.isFinite(pedido)) throw new RangeError("Instante de consulta inválido");
  const janela = () => janelaDoReplay(db, agora);
  const e = await lerRelogio(db, janela);
  if (e.fonte === "ao_vivo") return { fonte: "ao_vivo", revisao: e.revisao ?? 1, instante: Math.min(pedido ?? agora, agora), gtfsVersao: process.env.SMTR_GTFS_VERSION ?? null };
  const j = await janela();
  const instante = pedido !== undefined ? limitarNaJanela(j, pedido) : instanteSimulado(e, j, agora);
  return { fonte: "demonstracao", revisao: e.revisao ?? 1, instante, gtfsVersao: null };
}

/** Reject stale screens, including a round trip back to the same source. */
export function validarContexto(req: Request, c: ContextoOperacao) {
  return req.headers.get("x-contexto-operacao") === chaveContexto(c) ? null
    : Response.json({ erro: "A fonte de dados mudou. Atualize a tela antes de continuar." }, { status: 409 });
}
export async function contextoHttp(db: Db, t?: string) {
  try { return await contextoDaConsulta(db, t); }
  catch (e) {
    if (e instanceof RangeError) return Response.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
