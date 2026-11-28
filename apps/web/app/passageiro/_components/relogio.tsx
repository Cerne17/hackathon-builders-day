"use client";

import { useEffect, useState } from "react";
import { type Relogio, buscarRelogio } from "../_lib/api";
import { fimDoReplay, iniciarRelogioPessoal, instantePessoal, usaRelogioPessoal } from "../_lib/relogio-pessoal";
import { horaSeg } from "../_lib/util";

/**
 * Simulated clock (ADR 0004). By default the passenger's own clock, started
 * when the app opens (see relogio-pessoal.ts); with `?relogio=compartilhado`,
 * the shared clock fetched from the server and ticked locally.
 */
export function useRelogio() {
  const [base, setBase] = useState<(Relogio & { lidoEm: number }) | null>(null);
  const [agora, setAgora] = useState(0);
  const [pessoal, setPessoal] = useState(false);
  useEffect(() => {
    if (usaRelogioPessoal()) {
      iniciarRelogioPessoal();
      // Client-only decision (reads the URL); the first render matches the server.
      void Promise.resolve().then(() => setPessoal(true));
      const b = setInterval(() => setAgora(Date.now()), 1000);
      return () => clearInterval(b);
    }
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
  if (pessoal) {
    const ms = agora ? instantePessoal(agora) : null;
    return ms === null ? null : { ms, pausado: false, pessoal: true, fim: fimDoReplay(ms) };
  }
  if (!base) return null;
  const inicio = Date.parse(base.instante);
  const ms = base.pausado ? inicio : inicio + Math.max(0, agora - base.lidoEm) * base.velocidade;
  return { ms, pausado: base.pausado, pessoal: false, fim: false };
}

export function BarraRelogio({ relogio, onRecomecar }: { relogio: ReturnType<typeof useRelogio>; onRecomecar?: () => void }) {
  const podeRecomecar = relogio?.pessoal && onRecomecar;
  return (
    <button
      type="button"
      disabled={!podeRecomecar}
      onClick={onRecomecar}
      title={podeRecomecar ? "Recomeçar às 10:15" : undefined}
      className="absolute left-1/2 top-[max(10px,env(safe-area-inset-top))] z-30 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-pill border border-surface-2 bg-surface px-3 py-1 text-[11px] font-semibold text-text-muted">
      <span className="size-1.5 rounded-full bg-info" />
      Horário simulado · sáb 03/01 ·{" "}
      <span className="font-mono tabular-nums text-text">{relogio ? horaSeg(relogio.ms) : "--:--:--"}</span>
      {relogio?.pausado && <span>(pausado)</span>}
      {relogio?.fim && <span>(fim do replay · toque para recomeçar)</span>}
      {podeRecomecar && !relogio?.fim && <span className="text-verde">↺</span>}
    </button>
  );
}
