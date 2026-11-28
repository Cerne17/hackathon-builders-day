import { corDaLinha, textoSobre } from "../_lib/util";

/** Line number on its official GTFS color. */
export function Linha({ numero, cor, pequeno = false }: { numero: string; cor?: string | null; pequeno?: boolean }) {
  const fundo = corDaLinha(cor);
  return (
    <span
      className={`inline-block rounded-sm font-extrabold leading-snug ${pequeno ? "px-1.5 py-px text-xs" : "px-2.5 py-0.5 text-sm"}`}
      style={{ background: fundo, color: textoSobre(fundo) }}
    >
      {numero}
    </span>
  );
}
