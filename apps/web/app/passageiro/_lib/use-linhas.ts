"use client";

import type { RespostaLinha } from "@repo/shared";
import { useEffect, useState } from "react";
import { buscarLinha } from "./api";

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
