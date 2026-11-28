"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FormEvent, ReactNode } from "react";
import { Suspense, useState } from "react";
import { authClient } from "@/lib/auth-client";

/** `?motivo=operador`: the proxy sent a signed-in non-operator here from /operador. */
function AvisoMotivo() {
  if (useSearchParams().get("motivo") !== "operador") return null;
  return (
    <p role="status" className="rounded-md border border-surface-2 bg-surface p-3 text-sm">
      O painel é só para operadores da SMTR. Você está com outra conta: entre com a conta de operador.
    </p>
  );
}

const campo = "w-full rounded-sm border border-surface-2 bg-ink px-3 py-2 text-base text-text";

export function FormularioConta({ cadastro = false, extra }: { cadastro?: boolean; extra?: ReactNode }) {
  const router = useRouter();
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState<string>();

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setPendente(true);
    setErro(undefined);

    const campos = new FormData(evento.currentTarget);
    const email = String(campos.get("email")).trim();
    const password = String(campos.get("senha"));
    try {
      const { data, error } = cadastro
        ? await authClient.signUp.email({ email, password, name: String(campos.get("nome")).trim() })
        : await authClient.signIn.email({ email, password });

      if (!error && data) {
        // `?volta=/passageiro` brings the passenger back where they tapped "Entrar" (#59).
        const volta = new URLSearchParams(window.location.search).get("volta");
        const seguro = volta && volta.startsWith("/") && !volta.startsWith("//") ? volta : null;
        router.replace(data.user.papel === "operador" ? "/operador" : (seguro ?? "/conta"));
        router.refresh();
        return;
      }
      setErro(error?.status === 429
        ? "Muitas tentativas. Aguarde um minuto e tente novamente."
        : cadastro ? "Não foi possível criar a conta. Confira o e-mail e a senha."
          : "Não foi possível entrar. Confira o e-mail e a senha.");
    } catch {
      setErro("Não foi possível conectar. Tente novamente.");
    }
    setPendente(false);
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-12">
      <Link href="/" className="self-start text-sm font-semibold text-verde underline">Início</Link>
      <h1 className="text-3xl font-extrabold">{cadastro ? "Criar conta" : "Entrar"}</h1>
      {!cadastro && (
        <Suspense>
          <AvisoMotivo />
        </Suspense>
      )}
      <form onSubmit={enviar} className="grid gap-5 rounded-md border border-surface-2 bg-surface p-5">
        {cadastro && (
          <label className="grid gap-1.5 text-sm font-semibold">
            Nome
            <input className={campo} name="nome" autoComplete="name" required maxLength={100} />
          </label>
        )}
        <label className="grid gap-1.5 text-sm font-semibold">
          E-mail
          <input className={campo} name="email" type="email" autoComplete="email" required />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">
          Senha
          <input className={campo} name="senha" type="password"
            autoComplete={cadastro ? "new-password" : "current-password"}
            required minLength={cadastro ? 8 : undefined} maxLength={128}
            aria-describedby={cadastro ? "requisito-senha" : undefined} />
          {cadastro && <span id="requisito-senha" className="text-xs font-normal text-text-muted">Use pelo menos 8 caracteres.</span>}
        </label>
        {erro && <p role="alert" className="text-sm text-alerta">{erro}</p>}
        <button type="submit" disabled={pendente} className="btn-cta disabled:opacity-60">
          {pendente ? "Aguarde…" : cadastro ? "Criar conta" : "Entrar"}
        </button>
      </form>
      <Link href={cadastro ? "/entrar" : "/criar-conta"} className="self-start text-sm font-semibold text-verde underline">
        {cadastro ? "Já tenho conta" : "Criar conta de passageiro"}
      </Link>
      {extra}
    </main>
  );
}
