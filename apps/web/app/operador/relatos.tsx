import { type GrupoRelatos, ROTULO_RELATO } from "@/lib/relatos-operador";

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/**
 * Passenger reports from the app (shooting, fire, delays…), grouped, for the
 * operator to weigh. Compact, for the queue column; opens by itself when a
 * report is about passenger safety.
 */
export function RelatosPassageiros({ grupos }: { grupos: GrupoRelatos[] }) {
  const total = grupos.reduce((s, g) => s + g.quantidade, 0);
  const risco = grupos.some((g) => g.risco);
  return (
    <details open={risco} aria-label="Relatos de passageiros" className="rounded-md border border-surface-2 bg-surface p-3 text-sm">
      <summary className="cursor-pointer font-bold">
        Relatos de passageiros ({total})
        {risco && <span className="ml-2 text-xs font-bold text-alerta">risco à segurança</span>}
      </summary>
      <p className="mt-2 text-xs text-text-muted">Relato é candidato, não fato. Confira com o GPS e a fila antes de avisar.</p>
      {grupos.length === 0 ? (
        <p className="mt-2 text-text-muted">Nenhum relato até este horário.</p>
      ) : (
        <ul className="mt-2 grid gap-2">
          {grupos.slice(0, 12).map((g) => (
            <li
              key={`${g.tipo}|${g.servico}|${g.stopId}`}
              className={`grid gap-0.5 rounded-sm border p-2 ${g.risco ? "border-alerta" : "border-surface-2"}`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <b className={g.risco ? "text-alerta" : undefined}>{ROTULO_RELATO[g.tipo]}</b>
                <span className="font-mono text-xs text-text-muted">{hora(g.ultimo)}</span>
              </div>
              <p className="text-xs">
                {g.servico ? <>Linha <b>{g.servico}</b></> : "Linha não informada"}
                {g.ponto && <> · {g.ponto.split(" :: ")[0]}</>}
                {" · "}
                {g.quantidade === 1 ? "1 relato" : `${g.quantidade} relatos`}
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
    </details>
  );
}
