"use client";

import { EstadoSmtr } from "@/components/estado-smtr";
import { registrarContexto } from "@/lib/relogio-cliente";
import { instanteSimulado } from "@repo/gps";
import { useEffect, useState } from "react";
import { type Relogio, buscarRelogio } from "../_lib/api";
import { horaSeg } from "../_lib/util";

/** Display the shared operator clock, interpolated locally between reads. */
export function useRelogio() {
  const [base, setBase] = useState<(Relogio & { lidoEm: number }) | null>(null);
  const [agora, setAgora] = useState(0);
  useEffect(() => {
    let vivo = true;
    const ler = () =>
      buscarRelogio()
        .then((r) => {
          if (!vivo) return;
          if (!registrarContexto(r)) return;
          const t = Date.now();
          setBase({ ...r, lidoEm: t });
          setAgora(t);
        })
        .catch(() => {});
    ler();
    const a = setInterval(ler, 15_000);
    const b = setInterval(() => setAgora(Date.now()), 1000);
    const aoFocar = () => { void ler(); };
    window.addEventListener("focus", aoFocar);
    return () => {
      vivo = false;
      clearInterval(a);
      clearInterval(b);
      window.removeEventListener("focus", aoFocar);
    };
  }, []);
  if (!base) return null;
  const ms = base.fonte === "ao_vivo" ? Date.parse(base.instante) + Math.max(0, agora - base.lidoEm) : instanteSimulado({
    instanteBase: Date.parse(base.instante),
    ancoraReal: base.lidoEm,
    velocidade: base.velocidade,
    pausado: base.pausado,
  }, { inicio: Date.parse(base.janela.inicio), fim: Date.parse(base.janela.fim) }, Math.max(base.lidoEm, agora));
  return { contextoId: base.contextoId, fonte: base.fonte ?? "demonstracao", ms, pausado: base.pausado, fim: ms >= Date.parse(base.janela.fim) };
}

export function BarraRelogio({ relogio }: { relogio: ReturnType<typeof useRelogio> }) {
  return (
    <div
      aria-label="Fonte e horário dos dados"
      className="absolute left-1/2 top-[max(10px,env(safe-area-inset-top))] z-30 flex -translate-x-1/2 w-max max-w-[94vw] flex-wrap justify-center items-center gap-1.5 rounded-pill border border-surface-2 bg-surface px-3 py-1 text-[11px] font-semibold text-text-muted">
      <span className="size-1.5 rounded-full bg-info" />
      {relogio?.fonte === "ao_vivo" ? "Ao vivo" : "Dados de demonstração"} ·{" "}
      <span className="font-mono tabular-nums text-text">{relogio ? horaSeg(relogio.ms) : "--:--:--"}</span>
      <EstadoSmtr ativo={relogio?.fonte === "ao_vivo"} />
      {relogio?.fim ? <span>(fim)</span> : relogio?.pausado && <span>(pausado)</span>}
    </div>
  );
}
