/**
 * Writes the two mandatory forecast files to entregas/ (issue #14):
 *   entregas/previsoes-caso-principal.csv   (42,480 requests, Saturdays A and B)
 *   entregas/previsoes-caso-adicional.csv   (226 requests, line 371)
 * and checks them: one row per request, same keys, no blank forecast.
 *
 *   pnpm entregas:previsoes
 */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { prever } from "./prever";

const M = new URL("../../../data/builders-day-rio/mobilidade/", import.meta.url).pathname;
const OUT = new URL("../../../entregas/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const casos = [
  {
    nome: "caso-adicional",
    gps: [join(M, "caso-adicional/gps.jsonl.gz")],
    pedidos: join(M, "caso-adicional/pedidos-de-previsao.csv"),
  },
  {
    nome: "caso-principal",
    gps: [join(M, "caso-principal/gps-sabado-a.jsonl.xz"), join(M, "caso-principal/gps-sabado-b.jsonl.xz")],
    pedidos: join(M, "caso-principal/pedidos-de-previsao.csv"),
  },
];

const linhas = (f: string) => readFileSync(f, "utf8").trim().split("\n").slice(1);
for (const c of casos) {
  const saida = join(OUT, `previsoes-${c.nome}.csv`);
  console.time(c.nome);
  const conta = await prever({ gps: c.gps, pedidos: c.pedidos, saida, peso: 0 });
  console.timeEnd(c.nome);

  // Checks: keys in order, every forecast filled and not before the request time.
  const pedidos = linhas(c.pedidos);
  const prev = linhas(saida);
  const cab = readFileSync(c.pedidos, "utf8").split("\n")[0].replace(/^﻿/, "").split(",");
  const [iF, iV, iS] = ["feita_em", "id_veiculo", "stop_id"].map((k) => cab.indexOf(k));
  let erros = 0;
  pedidos.forEach((p, i) => {
    const a = p.split(",");
    const [feita, veic, stop, chegada] = prev[i]?.split(",") ?? [];
    if (feita !== a[iF] || veic !== a[iV] || stop !== a[iS] || !chegada || Date.parse(chegada) < Date.parse(feita)) erros++;
  });
  console.log(`${c.nome}: ${prev.length}/${pedidos.length} linhas, ${erros} com problema →`, conta);
  if (erros || prev.length !== pedidos.length) process.exitCode = 1;
}
