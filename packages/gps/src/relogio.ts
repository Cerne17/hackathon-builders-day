/**
 * Simulated clock shared by the passenger and operator screens (ADR 0004:
 * every simulation shows its simulated time). Pure functions: the state lives
 * in the `relogio_simulado` table, so every viewer sees the same instant.
 */

/** Replay window of the main case, Saturday A: 10:00 to 11:10 in Rio (UTC-3). */
export const JANELA_SABADO_A = {
  inicio: Date.parse("2026-01-03T13:00:00Z"),
  fim: Date.parse("2026-01-03T14:10:00Z"),
} as const;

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

const limitar = (t: number) => Math.min(JANELA_SABADO_A.fim, Math.max(JANELA_SABADO_A.inicio, t));

/** Default: paused at 10:30 in Rio, real time, so the demo opens with the fleet on the street. */
export function relogioPadrao(agora = Date.now()): EstadoRelogio {
  return { instanteBase: Date.parse("2026-01-03T13:30:00Z"), ancoraReal: agora, velocidade: 1, pausado: true };
}

/** The simulated instant now, clamped to the replay window. */
export function instanteSimulado(e: EstadoRelogio, agora = Date.now()): number {
  if (e.pausado) return limitar(e.instanteBase);
  return limitar(e.instanteBase + (agora - e.ancoraReal) * e.velocidade);
}

/** Applies a command and returns the new state, re-anchored at `agora`. */
export function comandar(e: EstadoRelogio, cmd: ComandoRelogio, agora = Date.now()): EstadoRelogio {
  const atual = instanteSimulado(e, agora);
  switch (cmd.acao) {
    case "iniciar":
      return {
        instanteBase: limitar(cmd.instante ?? JANELA_SABADO_A.inicio),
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
