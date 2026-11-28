"use client";

import type { FavoritoApi, TipoFavorito, TrajetoApi } from "@repo/shared";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { authClient } from "@/lib/auth-client";
import { Avisos } from "./avisos";

/**
 * The signed-in passenger's favorites and route history (#22). Drop these on
 * any passenger screen: `BotaoFavoritar` on a stop sheet or a line screen,
 * `MeusFavoritos` (with the alerts of every favorite) and `HistoricoDeTrajetos`
 * on the home screen. Anonymous passengers see a sign-in link instead.
 */

type Estado = { status: "carregando" | "anonimo" | "pronto" | "erro"; favoritos: FavoritoApi[] };

// One store for every component on the page, so ten favorite buttons make one request.
let estado: Estado = { status: "carregando", favoritos: [] };
let pedido: Promise<void> | undefined;
const ouvintes = new Set<() => void>();
const definir = (e: Estado) => {
  estado = e;
  ouvintes.forEach((o) => o());
};

async function lerResposta(r: Response) {
  if (r.status === 401) return definir({ status: "anonimo", favoritos: [] });
  if (!r.ok) return definir({ ...estado, status: "erro" });
  const d = (await r.json()) as { favoritos: FavoritoApi[] };
  definir({ status: "pronto", favoritos: d.favoritos });
}

function carregar() {
  // Ask for the session first (200 with null when signed out), so anonymous
  // visitors never hit /api/favoritos and get a 401 in the console (#105).
  pedido ??= authClient
    .getSession()
    .then(({ data }) => (data ? fetch("/api/favoritos").then(lerResposta) : definir({ status: "anonimo", favoritos: [] })))
    .catch(() => definir({ ...estado, status: "erro" }));
  return pedido;
}

/** The signed-in passenger's favorites, shared by every component on the page. */
export function useFavoritos() {
  useEffect(() => void carregar(), []);
  return useSyncExternalStore(
    (o) => (ouvintes.add(o), () => ouvintes.delete(o)),
    () => estado,
    () => estado,
  );
}

const alternar = (f: { tipo: TipoFavorito; ref: string; rotulo: string }, marcado: boolean) =>
  (marcado
    ? fetch(`/api/favoritos?${new URLSearchParams({ tipo: f.tipo, ref: f.ref })}`, { method: "DELETE" })
    : fetch("/api/favoritos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) })
  )
    .then(lerResposta)
    .catch(() => definir({ ...estado, status: "erro" }));

/** Sign-in link that brings the passenger back to this page afterwards (#59). */
export function Entrar({ texto }: { texto: string }) {
  const volta = useSyncExternalStore(
    () => () => {},
    () => window.location.pathname,
    () => "",
  );
  return (
    <Link href={volta ? `/entrar?volta=${encodeURIComponent(volta)}` : "/entrar"} className="w-fit text-sm font-semibold text-verde underline">
      {texto}
    </Link>
  );
}

/** Star a stop (`ref` = stop_id) or a line (`ref` = shape_id of the direction; older favorites hold the line number). */
export function BotaoFavoritar({ tipo, ref, rotulo }: { tipo: TipoFavorito; ref: string; rotulo: string }) {
  const { status, favoritos } = useFavoritos();
  if (status === "anonimo") return <Entrar texto="Entre para favoritar" />;
  const marcado = favoritos.some((f) => f.tipo === tipo && f.ref === ref);
  return (
    <button
      type="button"
      aria-pressed={marcado}
      disabled={status === "carregando"}
      onClick={() => alternar({ tipo, ref, rotulo }, marcado)}
      className="w-fit rounded-md border border-surface-2 bg-surface px-3 py-1.5 text-sm font-semibold text-text disabled:opacity-50 aria-pressed:bg-esmeralda aria-pressed:text-on-esmeralda"
    >
      {marcado ? "Favorito" : "Favoritar"}
    </button>
  );
}

/**
 * Favorite stops and lines, with the SMTR alerts on any of them. `href` turns
 * each favorite into a link to the stop or line screen.
 */
export function MeusFavoritos({ href }: { href?: (f: FavoritoApi) => string }) {
  const { status, favoritos } = useFavoritos();
  if (status === "carregando") return <p className="text-sm text-text-muted">Carregando favoritos…</p>;
  if (status === "anonimo") return <Entrar texto="Entre para ver seus favoritos" />;
  if (status === "erro") return <p className="text-sm text-text-muted">Não foi possível carregar os favoritos.</p>;
  if (!favoritos.length) {
    return <p className="text-sm text-text-muted">Nenhum favorito ainda. Favorite um ponto ou uma linha para ver os avisos dela aqui.</p>;
  }
  const pontos = favoritos.filter((f) => f.tipo === "ponto").map((f) => f.ref);
  const linhas = favoritos.filter((f) => f.tipo === "linha").map((f) => f.ref);
  return (
    <div className="grid gap-3">
      <Avisos pontos={pontos} linhas={linhas} />
      <ul className="grid gap-2">
        {favoritos.map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-3 rounded-md bg-surface p-3">
            <span className="grid">
              <span className="kicker text-xs text-text-muted">{f.tipo === "ponto" ? "Ponto" : "Linha"}</span>
              {href ? (
                <Link href={href(f)} className="font-semibold text-verde underline">
                  {f.rotulo}
                </Link>
              ) : (
                <span className="font-semibold">{f.rotulo}</span>
              )}
            </span>
            <button
              type="button"
              onClick={() => alternar(f, true)}
              className="text-sm font-semibold text-text-muted underline"
              aria-label={`Remover ${f.rotulo} dos favoritos`}
            >
              Remover
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Routes looked up while signed in, newest first. `href` reopens one on the routes screen. */
export function HistoricoDeTrajetos({ href }: { href?: (t: TrajetoApi) => string }) {
  const { status } = useFavoritos();
  const trajetos = useHistorico(status === "pronto");
  if (status === "anonimo") return <Entrar texto="Entre para guardar seus trajetos" />;
  if (status !== "pronto" || !trajetos) return <p className="text-sm text-text-muted">Carregando trajetos…</p>;
  if (!trajetos.length) return <p className="text-sm text-text-muted">As rotas que você consultar aparecem aqui.</p>;
  const hora = (iso: string) =>
    new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  return (
    <ul className="grid gap-2">
      {trajetos.map((t) => {
        const texto = `${t.deRotulo} → ${t.paraRotulo}`;
        return (
          <li key={t.id} className="grid rounded-md bg-surface p-3">
            {href ? (
              <Link href={href(t)} className="font-semibold text-verde underline">
                {texto}
              </Link>
            ) : (
              <span className="font-semibold">{texto}</span>
            )}
            <span className="font-mono text-xs text-text-muted">{hora(t.consultadoEm)}</span>
          </li>
        );
      })}
    </ul>
  );
}

function useHistorico(ativo: boolean) {
  const [trajetos, setTrajetos] = useState<TrajetoApi[] | null>(null);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    fetch("/api/historico")
      .then((r) => (r.ok ? (r.json() as Promise<{ trajetos: TrajetoApi[] }>) : { trajetos: [] }))
      .then((d) => vivo && setTrajetos(d.trajetos))
      .catch(() => vivo && setTrajetos([]));
    return () => {
      vivo = false;
    };
  }, [ativo, setTrajetos]);
  return trajetos;
}
