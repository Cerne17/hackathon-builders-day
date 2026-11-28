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
