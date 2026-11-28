"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function Sair() {
  const router = useRouter();
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState(false);

  async function sair() {
    setPendente(true);
    setErro(false);
    try {
      const { error } = await authClient.signOut();
      if (!error) {
        router.replace("/");
        router.refresh();
        return;
      }
    } catch {
      // Show the same retry message for connection and server failures.
    }
    setErro(true);
    setPendente(false);
  }

  return (
    <div className="grid gap-2">
      <button type="button" onClick={sair} disabled={pendente} className="w-fit font-semibold text-verde underline disabled:opacity-60">
        {pendente ? "Saindo…" : "Sair"}
      </button>
      {erro && <p role="alert" className="text-sm text-alerta">Não foi possível sair. Tente novamente.</p>}
    </div>
  );
}
