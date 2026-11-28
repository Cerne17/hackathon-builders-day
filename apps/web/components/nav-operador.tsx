import Link from "next/link";

const TELAS = [
  { id: "incidentes", rotulo: "Incidentes", href: "/operador" },
  { id: "mapa", rotulo: "Mapa", href: "/operador/mapa" },
  { id: "recorrencia", rotulo: "Recorrência", href: "/operador/recorrencia" },
] as const;

/** The same "SMTR · CCO" + tabs on every operator screen, so the operator always knows where they are. */
export function NavOperador({ atual }: { atual: (typeof TELAS)[number]["id"] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <Link href="/" className="text-sm font-semibold text-text-muted" title="Início">
        SMTR · CCO
      </Link>
      <nav aria-label="Telas do operador" className="flex gap-1 rounded-md bg-surface-2/60 p-1 text-sm font-semibold">
        {TELAS.map((t) =>
          t.id === atual ? (
            <span key={t.id} aria-current="page" className="rounded-sm bg-surface px-3 py-1.5">
              {t.rotulo}
            </span>
          ) : (
            <Link key={t.id} href={t.href} className="rounded-sm px-3 py-1.5 text-text-muted hover:text-text">
              {t.rotulo}
            </Link>
          ),
        )}
      </nav>
    </div>
  );
}
