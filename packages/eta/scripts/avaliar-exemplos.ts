/**
 * Scores the engine on the five solved examples with the official script.
 *   pnpm --filter @repo/eta avaliar [--peso 0.5]
 */
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { arquivosDeChegadas, calcularTrechos, createDb, gtfsShapeStops, gtfsShapes } from "@repo/db";
import { montarRede } from "../src/index";
import { prever } from "./prever";

const M = new URL("../../../data/builders-day-rio/mobilidade/", import.meta.url).pathname;
const i = process.argv.indexOf("--peso");
const peso = i > 0 ? Number(process.argv[i + 1]) : 0;
const out = join(tmpdir(), "eta-avaliacao");
mkdirSync(out, { recursive: true });

// The examples are cut from 21/11, which is also a history day. Build segment
// times from the other Saturdays only, in memory, so the score has no leakage.
const DIA_DOS_EXEMPLOS = "2026-11-21";
const db = createDb();
const [shapes, paradas] = await Promise.all([
  db.select({ shapeId: gtfsShapes.shapeId, pontos: gtfsShapes.pontos }).from(gtfsShapes),
  db.select().from(gtfsShapeStops),
]);
const historico = arquivosDeChegadas(join(M, "historico")).filter((a) => a.dia !== DIA_DOS_EXEMPLOS);
const calc = await calcularTrechos({
  arquivos: historico,
  paradas: paradas.map((p) => ({ shape_id: p.shapeId, seq: p.seq, stop_id: p.stopId, dist_m: p.distM })),
});
const velsTodas = calc.velocidades.filter((v) => v.faixaMin === -1).map((v) => v.medianaMps).sort((a, b) => a - b);
const rede = montarRede({
  shapes,
  paradas,
  tempos: calc.trechos,
  velocidades: calc.velocidades,
  velocidadeRedeMps: velsTodas[Math.floor(velsTodas.length / 2)],
});
console.log(`histórico usado: ${historico.map((a) => a.dia).join(", ")} (sem ${DIA_DOS_EXEMPLOS})`);

const BASE: Record<string, number> = { "629": 45.2, "557": 38.3, "483": 26.1, "867": 46.9, "863": 42.6 };
const linhas: string[] = [];
for (const linha of Object.keys(BASE)) {
  const ex = join(M, "exemplos", `linha-${linha}`);
  const saida = join(out, `previsoes-${linha}.csv`);
  const conta = await prever({ gps: [join(ex, "gps.jsonl.gz")], pedidos: join(ex, "pedidos-de-previsao.csv"), saida, peso, rede });
  const r = execFileSync(
    "python3",
    ["-I", join(M, "scripts/avaliar_previsao.py"), "--previsoes", saida, "--pedidos", join(ex, "pedidos-de-previsao.csv"), "--chegadas", join(ex, "chegadas-observadas.csv")],
    { encoding: "utf8" },
  );
  const nota = r.match(/NOTA\. Dentro de 2 minutos: ([\d.]+)%/)?.[1];
  const mediana = r.match(/Erro mediano: ([\d.]+) min/)?.[1];
  linhas.push(
    `| ${linha} | ${BASE[linha].toFixed(1)}% | ${nota}% | ${mediana} min | ${conta.motor} / ${conta.linhaReta} / ${conta.ultimoRecurso} |`,
  );
}
console.log(`peso do ritmo = ${peso}\n`);
console.log("| Linha | Linha de base | Nossa nota (≤ 2 min) | Erro mediano | Motor / linha reta / último recurso |");
console.log("| --- | --- | --- | --- | --- |");
console.log(linhas.join("\n"));
