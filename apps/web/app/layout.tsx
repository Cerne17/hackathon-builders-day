import type { Metadata } from "next";
import { IBM_Plex_Mono, Montserrat } from "next/font/google";
import "./globals.css";

const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

// One name per area (#105): "Rato de Ônibus" for passengers (home, sign-in,
// account); the operator area sets its own in app/operador/layout.tsx.
export const metadata: Metadata = {
  title: "Rato de Ônibus",
  description: "Quando o próximo ônibus chega e o caminho até o destino, no Rio; e o painel de incidentes da SMTR.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${montserrat.variable} ${plexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
