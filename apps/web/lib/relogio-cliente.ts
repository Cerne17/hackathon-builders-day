"use client";

import { useEffect, useState } from "react";

/** What GET/POST /api/replay/relogio return. */
export type EstadoRelogioJson = {
  fonte?: "demonstracao" | "ao_vivo";
  contextoId?: string;
  revisao?: number;
  gtfsVersao?: string | null;
  instante: string;
  velocidade: number;
  pausado: boolean;
  janela: { inicio: string; fim: string };
};

/** Fired by the clock controls after every change, so other components follow at once. */
export const EVENTO_RELOGIO = "relogio:atualizado";

let contextoAtual: string | undefined;
let revisaoAtual = 0;
export function registrarContexto(d: EstadoRelogioJson) {
  if (d.revisao !== undefined && d.revisao < revisaoAtual) return false;
  revisaoAtual = d.revisao ?? revisaoAtual;
  contextoAtual = d.contextoId;
  return true;
}
export function headersContexto(): Record<string, string> { return contextoAtual ? { "x-contexto-operacao": contextoAtual } : {}; }

const SINCRONIZAR_MS = 15_000;
const TIQUE_MS = 250;

/**
 * The shared simulated clock, ticking locally between server reads (every
 * 15 s, on focus, and whenever the controls change it). `ms` is the simulated
 * instant now, clamped to the replay window.
 */
export function useRelogioSimulado() {
  const [base, setBase] = useState<EstadoRelogioJson & { recebidoEm: number }>();
  const [agora, setAgora] = useState(0);

  useEffect(() => {
    let vivo = true;
    const aplicar = (d: EstadoRelogioJson) => {
      if (!vivo) return;
      if (!registrarContexto(d)) return;
      const t = Date.now();
      setBase({ ...d, recebidoEm: t });
      setAgora(t);
    };
    const ler = () =>
      fetch("/api/replay/relogio", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<EstadoRelogioJson>) : null))
        .then((d) => d && aplicar(d))
        .catch(() => {});
    const aoMudar = (e: Event) => aplicar((e as CustomEvent<EstadoRelogioJson>).detail);
    ler();
    const s = setInterval(ler, SINCRONIZAR_MS);
    const tique = setInterval(() => setAgora(Date.now()), TIQUE_MS);
    window.addEventListener("focus", ler);
    window.addEventListener(EVENTO_RELOGIO, aoMudar);
    return () => {
      vivo = false;
      clearInterval(s);
      clearInterval(tique);
      window.removeEventListener("focus", ler);
      window.removeEventListener(EVENTO_RELOGIO, aoMudar);
    };
  }, []);

  if (!base) return undefined;
  const fim = Date.parse(base.janela.fim);
  const decorrido = base.pausado ? 0 : Math.max(0, agora - base.recebidoEm) * base.velocidade;
  return { ...base, ms: Math.min(fim, Date.parse(base.instante) + decorrido) };
}
