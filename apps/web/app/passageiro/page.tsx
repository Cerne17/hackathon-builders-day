import type { Metadata, Viewport } from "next";
import { AppPassageiro } from "./_components/app";
import "./passageiro.css";

export const metadata: Metadata = {
  title: "Passageiro · Do Fundo do Poço",
  description: "Quando o próximo ônibus chega, o caminho até o destino e o que mudou no trajeto, no Rio.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function PaginaPassageiro() {
  return <AppPassageiro />;
}
