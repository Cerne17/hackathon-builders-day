import type { SVGProps } from "react";

const base = (p: SVGProps<SVGSVGElement>) => ({
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  ...p,
});

export const IcVoltar = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><path d="M15 18l-6-6 6-6" /></svg>);
export const IcSeta = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><path d="M5 12h14M13 6l6 6-6 6" /></svg>);
export const IcOuvir = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11" /></svg>);
export const IcMic = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></svg>);
export const IcPin = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>);
export const IcAPe = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><circle cx="13" cy="4" r="2" /><path d="M10 22l2-7 3 3v6M9 12l3-4 4 3 3 1" /></svg>);
export const IcAviso = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18v.5" /></svg>);
export const IcSinal = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><path d="M4 12a8 8 0 0116 0M8 12a4 4 0 018 0" /><circle cx="12" cy="12" r="1.2" /></svg>);
export const IcSino = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4" /></svg>);
export const IcCheck = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><path d="M5 12l5 5L20 7" /></svg>);
export const IcAlvo = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><circle cx="12" cy="12" r="5" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></svg>);

/** One icon per kind of passenger report, shared by the report sheet and the trip end. */
const DESENHO_RELATO: Record<string, React.ReactNode> = {
  atraso: (<><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M9 2h6" /></>),
  nao_passou: (<><rect x="4" y="4" width="16" height="13" rx="2" /><path d="M7 20v-3M17 20v-3M3 3l18 18" /></>),
  lotado: (<><circle cx="8" cy="7" r="2.5" /><circle cx="16" cy="7" r="2.5" /><path d="M3 20v-3a4 4 0 014-4h2a4 4 0 014 4v3M13 13.5a4 4 0 012-.5h2a4 4 0 014 4v3" /></>),
  desvio: (<><path d="M6 21V9a4 4 0 014-4h8" /><path d="M15 2l3 3-3 3" /><path d="M6 14h-2M6 18h-2" /></>),
  nao_parou: (<><circle cx="12" cy="12" r="9" /><path d="M8 12h8" /></>),
  tiroteio: (<><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 1v4M12 19v4M1 12h4M19 12h4" /></>),
  fogo: (<path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-5 5-5 8-1-1-2-2-2-4-2 2-2 5-2 8 0 4 3 7 7 7z" />),
  acidente: (<><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18v.5" /></>),
  quebrou: (<path d="M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" />),
  assedio: (<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />),
  outro: (<><circle cx="6" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="18" cy="12" r="1.5" /></>),
};

export function IcRelato({ tipo, ...p }: SVGProps<SVGSVGElement> & { tipo: string }) {
  return <svg {...base(p)}>{DESENHO_RELATO[tipo] ?? DESENHO_RELATO.outro}</svg>;
}
/** Trip overview (#164): a route between two points. */
export const IcVisaoGeral = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><circle cx="6" cy="18" r="2.2" /><circle cx="18" cy="6" r="2.2" /><path d="M8 18h5a3 3 0 000-6h-2a3 3 0 010-6h5" /></svg>);
/** Recenter (#163): a navigation arrow. */
export const IcRecentralizar = (p: SVGProps<SVGSVGElement>) => (<svg {...base(p)}><path d="M12 3l7 18-7-4-7 4z" /></svg>);
