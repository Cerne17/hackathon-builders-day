/**
 * Simulated clock shared by the passenger and operator screens (ADR 0004:
 * every simulation shows its simulated time). Pure functions: the state lives
 * in the `relogio_simulado` table, so every viewer sees the same instant.
 */

/**
 * Replay window: the clock moves only inside it. Any day of the week and any
 * hours: the app derives it from the replay data that is loaded
 * (`posicoes_replay`), so a new GPS file needs no code change.
 */
export type Janela = { inicio: number; fim: number };

/**
 * Window of the event's main case (Saturday 03/01, 10:00 to 11:10 in Rio),
 * used only as a fallback when no replay data is loaded yet.
 */
export const JANELA_PADRAO: Janela = {
  inicio: Date.parse("2026-01-03T13:00:00Z"),
  fim: Date.parse("2026-01-03T14:10:00Z"),
};

/** Where a fresh clock starts: 30 minutes into the window, so the fleet is on the street. */
const INICIO_PADRAO_MS = 30 * 60_000;

export type EstadoRelogio = {
  /** Simulated instant at `ancoraReal` (epoch ms). */
  instanteBase: number;
  /** Real wall-clock time the state was last changed (epoch ms). */
  ancoraReal: number;
  /** Simulated seconds per real second. */
  velocidade: number;
  pausado: boolean;
};

export type ComandoRelogio =
  | { acao: "iniciar"; instante?: number; velocidade?: number }
  | { acao: "pausar" }
  | { acao: "retomar" }
  | { acao: "ajustar"; instante?: number; velocidade?: number };

export const limitarNaJanela = (j: Janela, t: number) => Math.min(j.fim, Math.max(j.inicio, t));

/** Default: paused 30 minutes into the window, real time, so the demo opens with the fleet on the street. */
export function relogioPadrao(janela: Janela, agora = Date.now()): EstadoRelogio {
  return { instanteBase: limitarNaJanela(janela, janela.inicio + INICIO_PADRAO_MS), ancoraReal: agora, velocidade: 1, pausado: true };
}

/** The simulated instant now, clamped to the replay window. */
export function instanteSimulado(e: EstadoRelogio, janela: Janela, agora = Date.now()): number {
  if (e.pausado) return limitarNaJanela(janela, e.instanteBase);
  return limitarNaJanela(janela, e.instanteBase + (agora - e.ancoraReal) * e.velocidade);
}

/** Applies a command and returns the new state, re-anchored at `agora`. */
export function comandar(e: EstadoRelogio, cmd: ComandoRelogio, janela: Janela, agora = Date.now()): EstadoRelogio {
  const limitar = (t: number) => limitarNaJanela(janela, t);
  const atual = instanteSimulado(e, janela, agora);
  switch (cmd.acao) {
    case "iniciar":
      return {
        instanteBase: limitar(cmd.instante ?? janela.inicio),
        ancoraReal: agora,
        velocidade: cmd.velocidade ?? e.velocidade,
        pausado: false,
      };
    case "pausar":
      return { ...e, instanteBase: atual, ancoraReal: agora, pausado: true };
    case "retomar":
      return { ...e, instanteBase: atual, ancoraReal: agora, pausado: false };
    case "ajustar":
      return {
        ...e,
        instanteBase: limitar(cmd.instante ?? atual),
        ancoraReal: agora,
        velocidade: cmd.velocidade ?? e.velocidade,
      };
  }
}
