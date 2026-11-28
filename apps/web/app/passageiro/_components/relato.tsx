"use client";

import { headersContexto } from "@/lib/relogio-cliente";

import type { CorpoRelato, RespostaRelato, TipoRelato } from "@repo/shared";
import { useState } from "react";
import { IcCheck, IcRelato } from "./icones";
import ratoAlerta from "@repo/brand/rato-de-onibus/roxo/alerta.png";
import Image from "next/image";
import { Ouvir } from "./ouvir";

export type ContextoRelato = Omit<CorpoRelato, "tipo" | "texto">;

export async function enviarRelato(corpo: CorpoRelato): Promise<RespostaRelato> {
  const r = await fetch("/api/relatos", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headersContexto() },
    body: JSON.stringify(corpo),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { erro?: string }).erro ?? "Não conseguimos enviar o relato");
  return j as RespostaRelato;
}

const CATEGORIAS: { tipo: TipoRelato; rotulo: string; risco?: boolean; seguranca?: string }[] = [
  { tipo: "tiroteio", rotulo: "Tiroteio ou violência", risco: true, seguranca: "Abaixe-se e fique longe das janelas. Ligue 190." },
  { tipo: "fogo", rotulo: "Ônibus pegando fogo", risco: true, seguranca: "Saia do ônibus e ligue 193." },
  { tipo: "acidente", rotulo: "Acidente" },
  { tipo: "quebrou", rotulo: "Ônibus quebrou" },
  { tipo: "desvio", rotulo: "Mudou o trajeto" },
  { tipo: "assedio", rotulo: "Assédio", seguranca: "Avise o motorista ou ligue 190." },
  { tipo: "outro", rotulo: "Outro" },
];

const EMERGENCIA = [
  { numero: "190", nome: "Polícia" },
  { numero: "193", nome: "Bombeiros" },
  { numero: "192", nome: "SAMU" },
];

/**
 * "Reportar problema" sheet: emergency numbers first, then one tap per kind of
 * problem. The report is stored with the line / stop / vehicle, never with the
 * person; what the API answers is what the screen says (no invented steps).
 */
export function GavetaRelato({ contexto, onFechar }: { contexto: ContextoRelato; onFechar: () => void }) {
  const [escolhida, setEscolhida] = useState<(typeof CATEGORIAS)[number] | null>(null);
  const [resultado, setResultado] = useState<RespostaRelato | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  /** "Outro" asks for a short description before sending. */
  const [escrevendo, setEscrevendo] = useState(false);
  const [texto, setTexto] = useState("");

  async function relatar(c: (typeof CATEGORIAS)[number], descricao?: string) {
    setEscolhida(c);
    setEnviando(true);
    setErro(null);
    try {
      setResultado(await enviarRelato({ ...contexto, tipo: c.tipo, texto: descricao }));
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <button type="button" aria-label="Fechar" onClick={onFechar} className="absolute inset-0 z-40 bg-profundo/50" />
      <div role="dialog" aria-label="Reportar problema" className="absolute inset-x-0 bottom-0 z-50 flex max-h-[88%] flex-col gap-4 overflow-y-auto rounded-t-[28px] bg-surface px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-2.5">
        <span className="h-1 w-10 self-center rounded bg-surface-2" />
        <div className="flex items-center justify-between gap-3">
          <div>
            <b className="block text-[17px] font-extrabold">O que está acontecendo?</b>
            <span className="text-xs text-text-muted">Um toque. Vai com a linha e o ponto, sem seus dados.</span>
          </div>
          <button type="button" onClick={onFechar} className="text-sm font-bold text-verde">
            Fechar
          </button>
        </div>

        <div className="flex flex-col gap-2.5 rounded-md bg-profundo px-3.5 py-3 text-on-profundo">
          <b className="text-sm">Em perigo? Se proteja e ligue.</b>
          <div className="grid grid-cols-3 gap-2">
            {EMERGENCIA.map((e) => (
              <span key={e.numero} className="flex select-all flex-col items-center rounded-sm bg-on-profundo/10 py-1.5 text-[11.5px] font-semibold">
                <span className="font-mono text-xl font-extrabold">{e.numero}</span>
                {e.nome}
              </span>
            ))}
          </div>
        </div>

        {escrevendo && !escolhida ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (texto.trim()) relatar(CATEGORIAS[CATEGORIAS.length - 1], texto.trim());
            }}
          >
            <label htmlFor="relato-outro" className="text-sm font-bold">
              Conte o que aconteceu
            </label>
            <textarea
              id="relato-outro"
              autoFocus
              maxLength={280}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Ex.: o ônibus está sem ar-condicionado e com a porta quebrada"
              className="min-h-24 w-full resize-none rounded-md border border-surface-2 bg-surface p-3 text-sm text-text"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setEscrevendo(false)} className="rounded-md border border-surface-2 px-4 py-2.5 text-sm font-bold">
                Voltar
              </button>
              <button type="submit" disabled={!texto.trim()} className="btn-cta flex-1 disabled:opacity-50">
                Enviar
              </button>
            </div>
          </form>
        ) : !escolhida ? (
          <div className="grid grid-cols-2 gap-2">
            {CATEGORIAS.map((c) => (
              <button
                key={c.tipo}
                type="button"
                onClick={() => (c.tipo === "outro" ? setEscrevendo(true) : relatar(c))}
                className="flex min-h-[76px] flex-col items-start gap-2 rounded-md border border-surface-2 bg-surface p-3 text-left text-[13.5px] font-bold leading-tight"
              >
                <IcRelato tipo={c.tipo} className={`size-6 ${c.risco ? "text-alerta" : "text-text"}`} />
                {c.rotulo}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {escolhida.seguranca && (
              <div className="flex items-start justify-between gap-3 rounded-md border-2 border-alerta px-3 py-2.5 text-sm leading-snug">
                <span>
                  <b className="text-alerta">{escolhida.rotulo}. </b>
                  {escolhida.seguranca}
                </span>
                <Ouvir texto={escolhida.seguranca} />
              </div>
            )}
            {enviando && <p className="text-sm text-text-muted">Enviando…</p>}
            {erro && <p className="text-sm text-alerta">{erro}</p>}
            {resultado && (
              <div className="flex flex-col gap-2 text-sm font-semibold">
                <Image src={ratoAlerta} alt="" aria-hidden className="h-20 w-auto self-start" />
                <span className="flex items-center gap-2">
                  <IcCheck className="size-4 text-verde" /> Relato registrado
                </span>
                <span className="flex items-center gap-2">
                  <IcCheck className="size-4 text-verde" />
                  {resultado.parecidos === 0
                    ? "Você é o primeiro a relatar isso aqui nos últimos 15 min"
                    : `Mais ${resultado.parecidos} relato${resultado.parecidos > 1 ? "s" : ""} igual${resultado.parecidos > 1 ? "is" : ""} nesta linha ou ponto nos últimos 15 min`}
                </span>
                <span className="text-xs font-normal text-text-muted">
                  Relato não é fato: aviso para outros passageiros só sai depois que o operador da SMTR confirmar.
                </span>
              </div>
            )}
            {!enviando && (
              <button type="button" onClick={onFechar} className="btn-cta w-full">
                Voltar à viagem
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
