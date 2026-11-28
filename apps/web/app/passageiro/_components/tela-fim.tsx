"use client";

import type { TipoRelato } from "@repo/shared";
import { useState } from "react";
import { minutos } from "../_lib/util";
import ratoFeliz from "@repo/brand/rato-de-onibus/roxo/feliz.png";
import Image from "next/image";
import { IcRelato } from "./icones";
import { Ouvir } from "./ouvir";
import { type ContextoRelato, enviarRelato } from "./relato";

const NOTAS = [
  { id: "ruim", rotulo: "Ruim", boca: "M8 16c2-2 6-2 8 0" },
  { id: "ok", rotulo: "Ok", boca: "M8 15h8" },
  { id: "boa", rotulo: "Boa", boca: "M8 14c2 2 6 2 8 0" },
] as const;
const PROBLEMAS: { rotulo: string; tipo: TipoRelato }[] = [
  { rotulo: "Demorou muito", tipo: "atraso" },
  { rotulo: "Não passou", tipo: "nao_passou" },
  { rotulo: "Muito cheio", tipo: "lotado" },
  { rotulo: "Mudou o trajeto", tipo: "desvio" },
  { rotulo: "Não parou no ponto", tipo: "nao_parou" },
  { rotulo: "Tiroteio no caminho", tipo: "tiroteio" },
  { rotulo: "Ônibus pegando fogo", tipo: "fogo" },
  { rotulo: "Outro", tipo: "outro" },
];

export function TelaFim({
  destino,
  duracaoS,
  previstoS,
  onNovaViagem,
  contexto,
}: {
  destino: string;
  duracaoS: number | null;
  previstoS: number;
  onNovaViagem: () => void;
  /** Line and stop of the last leg, so reports point at the right place. */
  contexto: ContextoRelato;
}) {
  const [nota, setNota] = useState<string | null>(null);
  const [problemas, setProblemas] = useState<TipoRelato[]>([]);
  const [outroTexto, setOutroTexto] = useState("");
  const comOutro = problemas.includes("outro");
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Under a minute means the trip was ended by hand right after boarding: no real duration to compare.
  if (duracaoS !== null && duracaoS < 60) duracaoS = null;
  const diff = duracaoS === null ? null : Math.round((duracaoS - previstoS) / 60);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-8 pt-16">
      <div className="flex flex-col items-center gap-1">
        <Image src={ratoFeliz} alt="" aria-hidden priority className="h-44 w-auto" />
        <p className="text-xl font-extrabold text-verde">Aí sim, mermão!</p>
      </div>
      <div className="flex flex-col gap-2.5 rounded-lg bg-profundo p-5 text-on-profundo">
        <span className="kicker text-[11px] opacity-80">Você chegou</span>
        <div className="flex items-start justify-between gap-3">
          <h1 className="display text-[28px] leading-none">{destino}</h1>
          <Ouvir escuro texto={`Aí sim! Você chegou em ${destino}. Como foi a viagem? Ruim, ok ou boa?`} />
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
              <div className="grid grid-cols-2 gap-2">
                {PROBLEMAS.map(({ rotulo, tipo }) => {
                  const on = problemas.includes(tipo);
                  const risco = tipo === "tiroteio" || tipo === "fogo";
                  return (
                    <button
                      key={tipo}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setProblemas((xs) => (on ? xs.filter((x) => x !== tipo) : [...xs, tipo]))}
                      className={`flex min-h-[76px] flex-col items-start gap-2 rounded-md p-3 text-left text-[13.5px] font-bold leading-tight ${
                        on ? "border-2 border-text bg-text text-ink" : "border border-surface-2 bg-surface"
                      }`}
                    >
                      <IcRelato tipo={tipo} className={`size-6 ${on ? "" : risco ? "text-alerta" : "text-text"}`} />
                      {rotulo}
                    </button>
                  );
                })}
              </div>
              {comOutro && (
                <label className="flex flex-col gap-1.5 text-sm font-bold">
                  Conte o que aconteceu
                  <textarea
                    maxLength={280}
                    value={outroTexto}
                    onChange={(e) => setOutroTexto(e.target.value)}
                    placeholder="Ex.: o motorista não abriu a porta de trás"
                    className="min-h-20 w-full resize-none rounded-md border border-surface-2 bg-surface p-3 text-sm font-normal text-text"
                  />
                </label>
              )}
              {erro && <p className="text-sm text-alerta">{erro}</p>}
              <button
                type="button"
                className="btn-cta w-full disabled:opacity-50"
                disabled={problemas.length === 0 || (comOutro && !outroTexto.trim())}
                onClick={async () => {
                  try {
                    await Promise.all(
                      problemas.map((tipo) =>
                        enviarRelato({ ...contexto, tipo, texto: tipo === "outro" ? outroTexto.trim() : undefined }),
                      ),
                    );
                    setEnviado(true);
                  } catch (e) {
                    setErro((e as Error).message);
                  }
                }}
              >
                Enviar
              </button>
            </div>
          )}
        </>
      )}
      <button type="button" onClick={onNovaViagem} className="mt-auto flex min-h-12 w-full items-center justify-center rounded-md border-2 border-surface-2 bg-surface text-[15px] font-extrabold">
        Nova viagem
      </button>
    </div>
  );
}
