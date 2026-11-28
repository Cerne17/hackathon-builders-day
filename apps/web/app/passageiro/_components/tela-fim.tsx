"use client";

import { useState } from "react";
import { minutos } from "../_lib/util";
import { Ouvir } from "./ouvir";

const NOTAS = [
  { id: "ruim", rotulo: "Ruim", boca: "M8 16c2-2 6-2 8 0" },
  { id: "ok", rotulo: "Ok", boca: "M8 15h8" },
  { id: "boa", rotulo: "Boa", boca: "M8 14c2 2 6 2 8 0" },
] as const;
const PROBLEMAS = ["Demorou muito", "Não passou", "Muito cheio", "Mudou o trajeto", "Não parou no ponto"];

export function TelaFim({
  destino,
  duracaoS,
  previstoS,
  onNovaViagem,
}: {
  destino: string;
  duracaoS: number | null;
  previstoS: number;
  onNovaViagem: () => void;
}) {
  const [nota, setNota] = useState<string | null>(null);
  const [problemas, setProblemas] = useState<string[]>([]);
  const [enviado, setEnviado] = useState(false);
  const diff = duracaoS === null ? null : Math.round((duracaoS - previstoS) / 60);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-8 pt-16">
      <div className="flex flex-col gap-2.5 rounded-lg bg-profundo p-5 text-on-profundo">
        <span className="kicker text-[11px] opacity-80">Você chegou</span>
        <div className="flex items-start justify-between gap-3">
          <h1 className="display text-[28px] leading-none">{destino}</h1>
          <Ouvir escuro texto={`Você chegou em ${destino}. Como foi a viagem? Ruim, ok ou boa?`} />
        </div>
        <p className="text-sm opacity-90">
          {duracaoS === null
            ? `Previsto: ${minutos(previstoS)} min de viagem.`
            : `${minutos(duracaoS)} min de viagem${diff === 0 ? ", como previsto." : diff! < 0 ? `, ${-diff!} min antes do previsto.` : `, ${diff} min depois do previsto.`}`}
        </p>
      </div>

      {enviado ? (
        <div className="flex flex-col items-center gap-1.5 py-3 text-center">
          <b className="text-base">Valeu!</b>
          <span className="text-[12.5px] text-text-muted">Boa próxima viagem.</span>
        </div>
      ) : (
        <>
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-text-muted">Como foi a viagem?</span>
            <div className="mt-2.5 grid grid-cols-3 gap-2.5">
              {NOTAS.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  aria-pressed={nota === n.id}
                  onClick={() => {
                    setNota(n.id);
                    if (n.id === "boa") setEnviado(true);
                  }}
                  className={`flex flex-col items-center gap-2 rounded-lg bg-surface px-1.5 pb-3 pt-4 text-[13px] font-bold ${nota === n.id ? "border-2 border-text" : "border border-surface-2"}`}
                >
                  <svg viewBox="0 0 24 24" className="size-[34px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
                    <circle cx="12" cy="12" r="9" />
                    <path d={`${n.boca}M9 10h.01M15 10h.01`} />
                  </svg>
                  {n.rotulo}
                </button>
              ))}
            </div>
          </div>
          {nota && nota !== "boa" && (
            <div className="flex flex-col gap-3">
              <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-text-muted">O que aconteceu?</span>
              <div className="flex flex-wrap gap-2">
                {PROBLEMAS.map((p) => {
                  const on = problemas.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setProblemas((xs) => (on ? xs.filter((x) => x !== p) : [...xs, p]))}
                      className={`rounded-pill border px-3.5 py-2 text-[13.5px] font-semibold ${on ? "border-text bg-text text-ink" : "border-surface-2 bg-surface"}`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
              <button type="button" className="btn-cta w-full" onClick={() => setEnviado(true)}>
                Enviar
              </button>
            </div>
          )}
        </>
      )}
      <button type="button" onClick={onNovaViagem} className="mt-auto py-2 text-sm font-bold text-verde">
        Nova viagem
      </button>
    </div>
  );
}
