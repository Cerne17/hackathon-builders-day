"use client";

import { useEffect, useState } from "react";
import { type Relogio, buscarRelogio } from "../_lib/api";
import { horaSeg } from "../_lib/util";

/**
 * Shared simulated clock (ADR 0004): fetched from the server and ticked
 * locally, so every screen shows the same replay instant.
 */
export function useRelogio() {
  const [base, setBase] = useState<(Relogio & { lidoEm: number }) | null>(null);
  const [agora, setAgora] = useState(0);
  useEffect(() => {
    let vivo = true;
    const ler = () =>
      buscarRelogio()
        .then((r) => {
          if (!vivo) return;
          const t = Date.now();
          setBase({ ...r, lidoEm: t });
          setAgora(t);
        })
        .catch(() => {});
    ler();
    const a = setInterval(ler, 30_000);
    const b = setInterval(() => setAgora(Date.now()), 1000);
    return () => {
      vivo = false;
      clearInterval(a);
      clearInterval(b);
    };
  }, []);
  if (!base) return null;
  const inicio = Date.parse(base.instante);
  const ms = base.pausado ? inicio : inicio + Math.max(0, agora - base.lidoEm) * base.velocidade;
  return { ms, pausado: base.pausado };
}

export function BarraRelogio({ relogio }: { relogio: ReturnType<typeof useRelogio> }) {
  return (
    <div className="pointer-events-none absolute left-1/2 top-[max(10px,env(safe-area-inset-top))] z-30 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-pill border border-surface-2 bg-surface px-3 py-1 text-[11px] font-semibold text-text-muted">
      <span className="size-1.5 rounded-full bg-info" />
      Horário simulado · sáb 03/01 ·{" "}
      <span className="font-mono tabular-nums text-text">{relogio ? horaSeg(relogio.ms) : "--:--:--"}</span>
      {relogio?.pausado && <span>(pausado)</span>}
    </div>
  );
}
