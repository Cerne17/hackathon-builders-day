import { type GrupoRelatos, ROTULO_RELATO } from "@/lib/relatos-operador";

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Passenger reports from the app (shooting, fire, delays…), grouped, for the operator to weigh. */
export function RelatosPassageiros({ grupos }: { grupos: GrupoRelatos[] }) {
  const total = grupos.reduce((s, g) => s + g.quantidade, 0);
  return (
    <section aria-label="Relatos de passageiros" className="grid gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold">
          Relatos de passageiros ({total})
        </h2>
        <p className="text-xs text-text-muted">
          Relato é candidato, não fato. Confira com o GPS e a fila antes de avisar passageiros.
        </p>
      </div>
      {grupos.length === 0 ? (
        <p className="text-sm text-text-muted">Nenhum relato até este horário.</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-2">
          {grupos.slice(0, 12).map((g) => (
            <li
              key={`${g.tipo}|${g.servico}|${g.stopId}`}
              className={`grid gap-1 rounded-md border bg-surface p-3 text-sm ${g.risco ? "border-alerta" : "border-surface-2"}`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <b className={g.risco ? "text-alerta" : undefined}>{ROTULO_RELATO[g.tipo]}</b>
                <span className="font-mono text-xs text-text-muted">{hora(g.ultimo)}</span>
              </div>
              <p>
                {g.servico ? <>Linha <b>{g.servico}</b></> : "Linha não informada"}
                {g.ponto && <> · {g.ponto.split(" :: ")[0]}</>}
              </p>
              <p className="text-text-muted">
                {g.quantidade === 1 ? "1 relato" : `${g.quantidade} relatos`}
                {g.quantidade >= 3 && " · vários passageiros"}
              </p>
              {g.textos.map((t, i) => (
                <p key={i} className="text-xs italic text-text-muted">
                  “{t}”
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
