import type { Metadata } from "next";

export const metadata: Metadata = { title: "Monitor da Mobilidade · SMTR" };

export default function LayoutOperador({ children }: LayoutProps<"/operador">) {
  return children;
}
