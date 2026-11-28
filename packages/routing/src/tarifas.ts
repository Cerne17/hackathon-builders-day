/**
 * Fare of a route from the GTFS fares (issue #64). Bilhete Único (BUC_*) gives
 * one free transfer to another integrated fare within its window (3 h);
 * executive lines (EXEC_*) are paid in full and have no integration.
 * Lines without a fare rule fall back to the Bilhete Único default.
 */
import { TARIFAS_GTFS, TARIFA_POR_LINHA } from "./tarifas-gtfs";

export const TARIFA_PADRAO = "BUC_IN" as const;
type FareId = keyof typeof TARIFAS_GTFS;

export type PrecoPerna = { linha: string; fareId: FareId; reais: number; integrada: boolean };
export type PrecoRota = {
  reais: number;
  pernas: PrecoPerna[];
  /** True when every leg is on an integrated fare (BUC or BRT): show the Bilhete Único note. */
  soBilheteUnico: boolean;
};

/** Fares that join the Bilhete Único integration. */
const integravel = (f: FareId) => f.startsWith("BUC") || f === "BRT";

export function tarifaDaLinha(linha: string): FareId {
  return TARIFA_POR_LINHA[linha] ?? TARIFA_PADRAO;
}

/**
 * Price of the bus legs in travel order, with their boarding times (s from the
 * start of the trip). An integrated leg is free when a previous paid integrated
 * leg still has a transfer left and is within the transfer window.
 */
export function precoDaRota(pernas: { linha: string; embarqueS: number }[]): PrecoRota {
  let credito: { restantes: number; ate: number } | null = null;
  const out: PrecoPerna[] = [];
  for (const p of pernas) {
    const fareId = tarifaDaLinha(p.linha);
    const t = TARIFAS_GTFS[fareId];
    if (integravel(fareId) && credito && credito.restantes > 0 && p.embarqueS <= credito.ate) {
      credito.restantes -= 1;
      out.push({ linha: p.linha, fareId, reais: 0, integrada: true });
      continue;
    }
    out.push({ linha: p.linha, fareId, reais: t.reais, integrada: false });
    if (integravel(fareId)) {
      credito = { restantes: t.integracoes ?? Infinity, ate: p.embarqueS + (t.janelaS ?? 3 * 3600) };
    }
  }
  return {
    reais: Math.round(out.reduce((s, p) => s + p.reais, 0) * 100) / 100,
    pernas: out,
    soBilheteUnico: out.every((p) => integravel(p.fareId)),
  };
}
