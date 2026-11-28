"use client";
import { useEffect, useState } from "react";

type Feed = { modal: "onibus" | "brt"; qualidade: "atual" | "antigo" | "indisponivel"; publicadoEm: string | null };
/** Polls our cached metadata, never the public feed. */
export function EstadoSmtr({ ativo }: { ativo: boolean }) {
  const [feeds, setFeeds] = useState<Feed[] | null | undefined>(undefined);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    const ler = () => fetch("/api/smtr/status", { cache: "no-store" }).then(r => {
      if (!r.ok) throw new Error("status");
      return r.json();
    }).then(d => { if (vivo) setFeeds(d.fonte === "ao_vivo" ? d.feeds : null); })
      .catch(() => { if (vivo) setFeeds(null); });
    void ler();
    const timer = setInterval(ler, 15_000);
    return () => { vivo = false; clearInterval(timer); };
  }, [ativo]);
  if (!ativo) return null;
  return <span className="text-xs text-text-muted" role="status">
    {feeds ? feeds.map(f => `${f.modal === "brt" ? "BRT" : "Ônibus"}: ${f.qualidade === "atual" ? "atualizado" : f.qualidade === "antigo" ? "dados antigos" : "indisponível"}${f.publicadoEm ? ` (${new Date(f.publicadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })})` : ""}`).join(" · ") : feeds === null ? "Não foi possível verificar a atualização da SMTR." : "Verificando dados da SMTR…"}
  </span>;
}
