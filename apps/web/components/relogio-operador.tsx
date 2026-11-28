"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { diaDaSemana } from "@/lib/janela-texto";
import { EVENTO_RELOGIO } from "@/lib/relogio-cliente";

type Estado = {
  instante: string;
  velocidade: number;
  pausado: boolean;
  janela: { inicio: string; fim: string };
  /** Local time the state was received: the clock ticks from here. */
  recebidoEm: number;
};

const SINCRONIZAR_MS = 15_000;
const VELOCIDADES = [1, 5, 10, 30, 60];
const hora = (ms: number) =>
  new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/Sao_Paulo" });

/**
 * Shared simulated clock for the operator screens (ADR 0004: the simulated
 * time is always visible). Ticks locally, resyncs with the server and, with
 * `atualizarPagina`, refreshes the server-rendered page whenever the
 * simulated minute changes, so the queue follows the clock (#56).
 */
export function RelogioOperador({ atualizarPagina = false, compacto = false }: { atualizarPagina?: boolean; compacto?: boolean }) {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>();
  const [agora, setAgora] = useState(0);
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState<string>();
  const minuto = useRef<number | undefined>(undefined);

  const aplicar = async (r: Response | null) => {
    if (!r?.ok) return false;
    const d = (await r.json()) as Omit<Estado, "recebidoEm">;
    setEstado({ ...d, recebidoEm: Date.now() });
    window.dispatchEvent(new CustomEvent(EVENTO_RELOGIO, { detail: d }));
    return true;
  };

  useEffect(() => {
    const sincronizar = () => fetch("/api/replay/relogio", { cache: "no-store" }).catch(() => null).then(aplicar);
    sincronizar();
    const s = setInterval(sincronizar, SINCRONIZAR_MS);
    const tique = setInterval(() => setAgora(Date.now()), 1000);
    return () => {
      clearInterval(s);
      clearInterval(tique);
    };
  }, []);

  const fim = estado ? Date.parse(estado.janela.fim) : 0;
  const inicio = estado ? Date.parse(estado.janela.inicio) : 0;
  const instante = estado
    ? Math.min(fim, Date.parse(estado.instante) + (estado.pausado ? 0 : Math.max(0, agora - estado.recebidoEm) * estado.velocidade))
    : undefined;

  useEffect(() => {
    if (instante === undefined || !atualizarPagina) return;
    const m = Math.floor(instante / 60_000);
    if (minuto.current !== undefined && minuto.current !== m) router.refresh();
    minuto.current = m;
  }, [instante, atualizarPagina, router]);

  async function comandar(corpo: Record<string, unknown>) {
    setPendente(true);
    setErro(undefined);
    const r = await fetch("/api/replay/relogio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    }).catch(() => null);
    if (!(await aplicar(r))) setErro("Não foi possível mudar o relógio.");
    setPendente(false);
    if (atualizarPagina) router.refresh();
  }

  return (
    <section
      aria-label="Simulação"
      className={
        compacto
          ? "flex flex-wrap items-center gap-x-4 gap-y-2 text-sm"
          : "grid gap-2 rounded-md border border-surface-2 bg-surface p-3 text-sm"
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-text-muted">{compacto || !estado ? "Simulação" : `Simulação · ${diaDaSemana(inicio)}`}</span>
        <span className="font-mono text-xl font-medium" aria-live="off">
          {instante === undefined ? "—" : hora(instante)}
        </span>
        {estado && (
          <span className="text-xs text-text-muted">
            {estado.pausado ? "pausado" : `${estado.velocidade}× tempo real`}
          </span>
        )}
      </div>
      {estado && instante !== undefined && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pendente}
            onClick={() => comandar({ acao: estado.pausado ? "retomar" : "pausar" })}
            className="rounded-sm border border-surface-2 px-2 py-1 font-semibold disabled:opacity-60"
          >
            {estado.pausado ? "Retomar" : "Pausar"}
          </button>
          <button
            type="button"
            disabled={pendente}
            onClick={() => comandar({ acao: "iniciar", instante: new Date(inicio).toISOString() })}
            className="rounded-sm border border-surface-2 px-2 py-1 font-semibold disabled:opacity-60"
          >
            Voltar às {hora(inicio).slice(0, 5)}
          </button>
          <label className="flex items-center gap-1">
            Velocidade
            <select
              value={estado.velocidade}
              disabled={pendente}
              onChange={(e) => comandar({ acao: "ajustar", velocidade: Number(e.target.value) })}
              className="rounded-sm border border-surface-2 bg-ink px-1 py-0.5"
            >
              {VELOCIDADES.map((v) => (
                <option key={v} value={v}>
                  {v}×
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1">
            Ir para
            <input
              type="range"
              min={inicio}
              max={fim}
              step={60_000}
              defaultValue={instante}
              disabled={pendente}
              onMouseUp={(e) => comandar({ acao: "ajustar", instante: new Date(Number(e.currentTarget.value)).toISOString() })}
              onKeyUp={(e) => comandar({ acao: "ajustar", instante: new Date(Number(e.currentTarget.value)).toISOString() })}
              onTouchEnd={(e) => comandar({ acao: "ajustar", instante: new Date(Number(e.currentTarget.value)).toISOString() })}
              aria-label="Mover o relógio simulado"
            />
          </label>
        </div>
      )}
      {!compacto && <p className="text-xs text-text-muted">O horário vale para operador e passageiros. Voltar ao início preserva as decisões e os avisos registrados.</p>}
      {erro && (
        <p role="alert" className="text-alerta">
          {erro}
        </p>
      )}
    </section>
  );
}
