import type { Metadata } from "next";
import { MapaAoVivo } from "./mapa-ao-vivo";

export const metadata: Metadata = {
  title: "Frota ao vivo · Rato de Ônibus",
  description: "Ônibus e BRT do Rio agora, pelo GTFS-Realtime da SMTR.",
};

export default function PaginaAoVivo() {
  return <MapaAoVivo />;
}
