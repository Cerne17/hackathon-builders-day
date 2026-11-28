"use client";

import type { AlertaApi } from "@repo/shared";
import { useEffect, useState } from "react";
import { parametroT } from "@/app/passageiro/_lib/relogio-pessoal";

/** Refresh period: an approved alert reaches the passenger in under a minute (#26). */
const ATUALIZAR_MS = 30_000;

/**
 * Alerts published by the SMTR operator for some stops and/or lines. Drop it
 * on the stop sheet, the line screen, the favorites list or a route.
 */
export function Avisos({ pontos = [], linhas = [] }: { pontos?: string[]; linhas?: string[] }) {
  const [alertas, setAlertas] = useState<AlertaApi[]>([]);
  const chave = `${pontos.join(",")}|${linhas.join(",")}`;

  useEffect(() => {
    if (!pontos.length && !linhas.length) return;
    const params = new URLSearchParams();
    if (pontos.length) params.set("ponto", pontos.join(","));
    if (linhas.length) params.set("linha", linhas.join(","));
    let ativo = true;
    const carregar = () =>
      // Passenger's own clock (#83): no alert from its future; empty in shared-clock mode.
      fetch(`/api/alertas?${params}${parametroT("&")}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ alertas: AlertaApi[] }>) : null))
        .then((d) => ativo && d && setAlertas(d.alertas))
        .catch(() => {});
    carregar();
    const id = setInterval(carregar, ATUALIZAR_MS);
    return () => {
      ativo = false;
      clearInterval(id);
    };
    // `chave` stands for the two arrays, which callers usually rebuild every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  if (!alertas.length) return null;
  return (
    <section aria-label="Avisos da SMTR" className="grid gap-2">
      {alertas.map((a) => (
        <article key={a.id} role="status" className="rounded-md border border-surface-2 bg-surface p-3 text-sm">
          <p className="kicker text-xs text-text-muted">
            Aviso SMTR · linha {a.servico} ·{" "}
            {new Date(a.publicadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}
          </p>
          <p className="mt-1">{a.texto}</p>
        </article>
      ))}
    </section>
  );
}
