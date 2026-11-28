/**
 * Checks the replay against the raw file ("Pronto quando" of issue #11).
 *
 * For a few instants, every vehicle in the snapshot must match a raw record
 * with the same `datetime` and position that was available at that instant
 * (`datetime` and `minuto_utc` before it). It also reports how often the
 * snapshot equals the naive "latest available raw record", which only differs
 * where cleaning dropped a bad reading.
 * Checks the GTFS link against the original reading and counts removed links.
 *
 * Reads snapshots from `posicoes_replay` when DATABASE_URL is set, otherwise
 * rebuilds them in memory.
 */
import { and, createDb, eq, posicoesReplay } from "@repo/db";
import { contagemDeVinculos, motivoVinculoInvalido } from "../src/index";
import { lerArquivoGps } from "../src/ler";
import { GPS_SABADO_A, carregarEnvLocal, snapshotsDoArquivo } from "./comum";
import { carregarTracados } from "./tracados";

type Ponto = { lat: number; lon: number; registradoEm: number; shapeId: string | null };

const INSTANTES = ["2026-01-03T13:20:00Z", "2026-01-03T13:41:00Z", "2026-01-03T13:45:00Z", "2026-01-03T14:10:00Z"].map(Date.parse);

carregarEnvLocal();
const db = process.env.DATABASE_URL ? createDb() : null;
const tracados = await carregarTracados(db);

async function snapshotsEsperados(): Promise<Map<number, Map<string, Ponto>>> {
  const out = new Map<number, Map<string, Ponto>>();
  if (db) {
    for (const t of INSTANTES) {
      const rows = await db.select().from(posicoesReplay).where(and(eq(posicoesReplay.instante, new Date(t))));
      out.set(t, new Map(rows.map((r) => [r.idVeiculo, {
        lat: r.latitude, lon: r.longitude, registradoEm: r.registradoEm.getTime(), shapeId: r.shapeId,
      }])));
    }
    return out;
  }
  for await (const s of snapshotsDoArquivo(GPS_SABADO_A, tracados)) {
    if (INSTANTES.includes(s.instante)) {
      out.set(s.instante, new Map(s.posicoes.map((p) => [p.idVeiculo, p])));
    }
  }
  return out;
}

const esperados = await snapshotsEsperados();
console.log(`Fonte dos snapshots: ${db ? "posicoes_replay (Neon)" : "memória"}`);

// Raw index: vehicle -> datetime -> positions, with the minute each was received.
type LeituraCrua = { t: number; recebido: number; lat: number; lon: number; servico: string | null; shapeId: string | null };
const cru = new Map<string, LeituraCrua[]>();
for await (const m of lerArquivoGps(GPS_SABADO_A)) {
  const recebido = Date.parse(m.minuto_utc);
  for (const r of m.registros) {
    let l = cru.get(r.id_veiculo);
    if (!l) cru.set(r.id_veiculo, (l = []));
    l.push({
      t: Date.parse(r.datetime), recebido, lat: r.latitude, lon: r.longitude,
      servico: r.servico, shapeId: r.shape_id?.trim() ? r.shape_id : null,
    });
  }
}

let falhas = 0;
for (const t of INSTANTES) {
  const snap = esperados.get(t);
  if (!snap) {
    console.log(`${new Date(t).toISOString()}: snapshot ausente`);
    falhas++;
    continue;
  }
  let confere = 0;
  let igualIngenuo = 0;
  const vinculosRemovidos = contagemDeVinculos();
  let vinculosDivergentes = 0;
  for (const [veiculo, p] of snap) {
    const disponiveis = (cru.get(veiculo) ?? []).filter((r) => r.t < t && r.recebido < t);
    const original = disponiveis.find((r) => r.t === p.registradoEm && r.lat === p.lat && r.lon === p.lon);
    if (!original) {
      if (falhas++ < 5) console.log(`  sem registro cru correspondente: ${veiculo} em ${new Date(t).toISOString()}`);
      continue;
    }
    confere++;
    const motivo = original.shapeId ? motivoVinculoInvalido(original, tracados.get(original.shapeId)) : null;
    if (p.shapeId !== (motivo ? null : original.shapeId)) {
      vinculosDivergentes++;
      falhas++;
    } else if (motivo) {
      vinculosRemovidos[motivo]++;
    }
    const ultimo = disponiveis.reduce((a, b) => (b.t > a.t ? b : a), disponiveis[0]);
    if (ultimo && ultimo.t === p.registradoEm) igualIngenuo++;
  }
  const pct = (n: number) => ((100 * n) / snap.size).toFixed(1);
  console.log(
    `${new Date(t).toISOString()}: ${snap.size} veículos, ${pct(confere)}% batem com o cru, ` +
      `${pct(igualIngenuo)}% iguais ao último registro cru disponível`,
  );
  console.log("  Vínculos ao GTFS removidos:", vinculosRemovidos, `| divergências: ${vinculosDivergentes}`);
}

if (falhas) {
  console.error(`${falhas} divergências.`);
  process.exit(1);
}
console.log("OK: as posições vêm do arquivo cru, respeitam a disponibilidade e têm o vínculo esperado com o GTFS.");
