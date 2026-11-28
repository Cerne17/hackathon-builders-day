"use client";

import { JANELA_SABADO_A } from "@repo/gps";

/**
 * Personal simulated clock: starts at 10:15 of the replay Saturday when the
 * passenger opens the app and runs in real time, so each test sees buses
 * moving without touching the shared operator clock (ADR 0004). Every passenger
 * API call sends this instant as `t`. `?relogio=compartilhado` in the URL falls
 * back to the shared clock, for demos synced with the operator screen.
 */
const INICIO = Date.parse("2026-01-03T13:15:00Z"); // 10:15 in Rio

let inicioReal: number | null = null;

export function usaRelogioPessoal() {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("relogio") !== "compartilhado";
}

/** (Re)starts the personal clock at 10:15. */
export function iniciarRelogioPessoal() {
  inicioReal = Date.now();
}

/** Current personal instant (ms), clamped to the replay window; null in shared mode. */
export function instantePessoal(agora = Date.now()): number | null {
  if (!usaRelogioPessoal()) return null;
  if (inicioReal === null) inicioReal = agora;
  return Math.min(JANELA_SABADO_A.fim, INICIO + (agora - inicioReal));
}

export const fimDoReplay = (ms: number) => ms >= JANELA_SABADO_A.fim;

/** `t=` query fragment for passenger APIs, empty in shared mode. */
export function parametroT(separador: "?" | "&") {
  const t = instantePessoal();
  return t === null ? "" : `${separador}t=${encodeURIComponent(new Date(t).toISOString())}`;
}
