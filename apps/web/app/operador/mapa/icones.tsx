/**
 * Operator map icons, drawn from one set of 24×24 SVG paths: rasterized for
 * MapLibre symbol layers and rendered inline in the side panel legend, so both
 * always match. Colors are brand token names, resolved by the caller.
 */

type Parte = { d: string; cor: "base" | "contraste" };
type Forma = { contorno: string; partes: Parte[] };

const ONIBUS_CORPO = "M8 2h8a3 3 0 0 1 3 3v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a3 3 0 0 1 3-3z";
const ONIBUS_RODAS = "M6 19h3v3H6zM15 19h3v3h-3z";
export const ONIBUS: Forma = {
  contorno: `${ONIBUS_CORPO}${ONIBUS_RODAS}`,
  partes: [
    { d: ONIBUS_RODAS, cor: "base" },
    { d: ONIBUS_CORPO, cor: "base" },
    { d: "M7 5h10v6H7z", cor: "contraste" },
    { d: "M7.5 14h2v2h-2zM14.5 14h2v2h-2z", cor: "contraste" },
  ],
};

const TRIANGULO = "M12 2.5 22.5 20.5H1.5z";
export const ALERTA: Forma = {
  contorno: TRIANGULO,
  partes: [
    { d: TRIANGULO, cor: "base" },
    { d: "M11 8h2v6.5h-2zM11 16h2v2h-2z", cor: "contraste" },
  ],
};

export type Cores = { base: string; contraste: string; borda: string };

/** Rasterizes a shape for `map.addImage` (pixelRatio 2, so it stays sharp). */
export function imagemDoIcone(forma: Forma, cores: Cores, px = 24, ratio = 2): ImageData {
  const lado = px * ratio;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = lado;
  const c = canvas.getContext("2d")!;
  c.scale(lado / 24, lado / 24);
  c.lineJoin = "round";
  // Light border first, so the icon separates from lines and other marks under it.
  c.strokeStyle = cores.borda;
  c.lineWidth = 2.5;
  c.stroke(new Path2D(forma.contorno));
  for (const p of forma.partes) {
    c.fillStyle = cores[p.cor];
    c.fill(new Path2D(p.d));
    if (forma === ALERTA && p.cor === "base") {
      // Round the triangle's corners with a stroke of the same color.
      c.strokeStyle = cores.base;
      c.lineWidth = 1.5;
      c.stroke(new Path2D(p.d));
    }
  }
  return c.getImageData(0, 0, lado, lado);
}

/** Same icon as inline SVG for the legend; colors are CSS token names. */
export function Icone({ forma, base, contraste, className }: { forma: Forma; base: string; contraste: string; className?: string }) {
  const fill = (cor: Parte["cor"]) => `var(--${cor === "base" ? base : contraste})`;
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} strokeLinejoin="round">
      {forma.partes.map((p, i) => (
        <path
          key={i}
          d={p.d}
          fill={fill(p.cor)}
          stroke={forma === ALERTA && p.cor === "base" ? fill(p.cor) : undefined}
          strokeWidth={1.5}
        />
      ))}
    </svg>
  );
}
