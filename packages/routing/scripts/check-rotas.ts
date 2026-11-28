/**
 * Acceptance check for #15 against Neon: loads the graph for Saturday 10:30,
 * routes Central do Brasil → Maracanã and prints the legs and timings.
 * Run: DATABASE_URL=... pnpm --filter @repo/routing rotas:check
 */
import { createDb } from "@repo/db";
import { carregarGrafo } from "../src/carregar";
import { rotear } from "../src/rotear";

const db = createDb();
const de = { lat: -22.9035, lon: -43.1909 }; // Central do Brasil
const para = { lat: -22.9122, lon: -43.2302 }; // Maracanã

let t = performance.now();
const g = await carregarGrafo(db, { dia: "sabado", minutosDoDia: 630 });
console.log(`grafo: ${g.pontos.size} pontos, ${g.tracados.length} traçados, ${(performance.now() - t).toFixed(0)} ms`);
console.log(`traçados com serviço às 10h30: ${g.tracados.filter((x) => x.intervaloS !== null).length}`);

t = performance.now();
const r = rotear(g, { origem: de, destino: para, raioAcessoM: 600 });
const ms = performance.now() - t;
for (const [nome, rota] of [["mais rápida", r.maisRapida], ["menos baldeações", r.menosBaldeacoes]] as const) {
  if (!rota) continue;
  console.log(`\n${nome}: ${(rota.totalS / 60).toFixed(1)} min, ${rota.embarques} ônibus, ${rota.aPeM.toFixed(0)} m a pé`);
  for (const p of rota.pernas)
    console.log(
      p.tipo === "pe"
        ? `  a pé ${p.distM.toFixed(0)} m: ${p.de.nome} → ${p.para.nome}`
        : `  ${p.linha} (${p.destino}) espera ${(p.esperaS / 60).toFixed(1)} min, ${(p.viagemS / 60).toFixed(1)} min, ${p.paradas[0].nome} → ${p.paradas.at(-1)!.nome}`,
    );
}
console.log(`\nrotear: ${ms.toFixed(0)} ms ${ms < 1000 ? "OK" : "LENTO (> 1 s)"}`);
if (!r.maisRapida) process.exitCode = 1;
