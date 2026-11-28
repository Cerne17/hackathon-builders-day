"use client";

import { useEffect, useState } from "react";
import { falar, pararFala } from "../_lib/voz";
import { IcOuvir } from "./icones";

/** Speaker button: reads the screen's main instruction aloud (accessibility for people who do not read). */
export function Ouvir({ texto, escuro = false, className = "" }: { texto: string; escuro?: boolean; className?: string }) {
  const [falando, setFalando] = useState(false);
  useEffect(() => () => pararFala(), []);
  return (
    <button
      type="button"
      aria-label="Ouvir"
      title="Ouvir"
      onClick={() => {
        if (falando) {
          pararFala();
          setFalando(false);
          return;
        }
        if (falar(texto, () => setFalando(false))) setFalando(true);
      }}
      className={`grid size-10 shrink-0 place-items-center rounded-full border ${
        falando
          ? "border-esmeralda bg-esmeralda text-on-esmeralda"
          : escuro
            ? "border-transparent bg-on-profundo/15 text-on-profundo"
            : "border-surface-2 bg-surface text-text"
      } ${className}`}
    >
      <IcOuvir className="size-[18px]" />
    </button>
  );
}
