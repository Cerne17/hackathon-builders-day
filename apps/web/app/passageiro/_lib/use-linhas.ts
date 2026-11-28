"use client";

import type { RespostaLinha } from "@repo/shared";
import { useEffect, useState } from "react";
import { type Caminhada, buscarCaminhada, buscarLinha } from "./api";

const cache = new Map<string, Promise<RespostaLinha>>();

/** Line details (color, shape, stops) by shapeId, fetched once per session. */
export function useLinhas(shapeIds: string[]) {
  const [linhas, setLinhas] = useState<Map<string, RespostaLinha>>(new Map());
  const chave = shapeIds.join("|");
  useEffect(() => {
    let vivo = true;
    const ids = chave ? chave.split("|") : [];
    for (const id of ids) {
      let p = cache.get(id);
      if (!p) {
        p = buscarLinha(id);
        p.catch(() => cache.delete(id));
        cache.set(id, p);
      }
      p.then((l) => vivo && setLinhas((m) => new Map(m).set(id, l))).catch(() => {});
    }
    return () => {
      vivo = false;
    };
  }, [chave]);
  return linhas;
}

/** Polls a fetcher every `ms` while mounted; returns the latest value and error. */
export function usePolling<T>(buscar: (() => Promise<T>) | null, ms: number) {
  const [dado, setDado] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!buscar) return;
    let vivo = true;
    const ler = () =>
      buscar()
        .then((d) => vivo && (setDado(d), setErro(null)))
        .catch((e: Error) => vivo && setErro(e.message));
    ler();
    const id = setInterval(ler, ms);
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, [buscar, ms]);
  return { dado, erro };
}

/**
 * Walking path between two points along the streets (#84). Refetches only
 * when either end moves ~11 m or more, so a phone's GPS jitter costs nothing.
 */
export function useCaminhada(de: { lat: number; lon: number }, para: { lat: number; lon: number }) {
  const chave = [de.lat, de.lon, para.lat, para.lon].map((x) => x.toFixed(4)).join(",");
  const [estado, setEstado] = useState<{ chave: string; c: Caminhada } | null>(null);
  useEffect(() => {
    let vivo = true;
    const [a, b, c, d] = chave.split(",").map(Number);
    buscarCaminhada({ lat: a, lon: b }, { lat: c, lon: d })
      .then((r) => vivo && setEstado({ chave, c: r }))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [chave]);
  // A path for other ends is stale: better the straight line than a wrong street.
  return estado?.chave === chave ? estado.c : null;
}
