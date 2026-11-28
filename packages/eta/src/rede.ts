import {
  type Db,
  FAIXA_TODAS,
  MIN_N_FAIXA,
  type TempoTrecho,
  asc,
  faixaDoMinuto,
  gt,
  gtfsShapeStops,
  gtfsShapes,
  resolverTempos,
  sql,
  tracadoVelocidades,
  trechoTempos,
} from "@repo/db";
import type { PontoTracado } from "./geo";

export type Parada = { seq: number; stopId: string; distM: number };

export type Tracado = {
  shapeId: string;
  pontos: PontoTracado[];
  paradas: Parada[];
  /** Segment times for a 15-min slot (cached). */
  tempos(faixa: number): TempoTrecho[];
};

export type Rede = {
  tracado(shapeId: string): Tracado | undefined;
  /** Network median speed (m/s), for vehicles without a usable shape. */
  velocidadeRedeMps: number;
};

type LinhaTempo = typeof trechoTempos.$inferSelect;
type LinhaVel = typeof tracadoVelocidades.$inferSelect;

/** Builds a network from plain rows: used by `carregarRede` and by tests. */
export function montarRede(dados: {
  shapes: { shapeId: string; pontos: PontoTracado[] }[];
  paradas: (Parada & { shapeId: string })[];
  tempos: LinhaTempo[];
  velocidades: LinhaVel[];
  velocidadeRedeMps: number;
}): Rede {
  const agrupar = <T extends { shapeId: string }>(xs: T[]) => {
    const m = new Map<string, T[]>();
    for (const x of xs) {
      const l = m.get(x.shapeId);
      if (l) l.push(x);
      else m.set(x.shapeId, [x]);
    }
    return m;
  };
  const paradas = agrupar(dados.paradas);
  const tempos = agrupar(dados.tempos);
  const vels = agrupar(dados.velocidades);
  const tracados = new Map<string, Tracado>();
  for (const s of dados.shapes) {
    const ps = (paradas.get(s.shapeId) ?? []).sort((a, b) => a.seq - b.seq);
    if (ps.length < 2) continue;
    const cache = new Map<number, TempoTrecho[]>();
    tracados.set(s.shapeId, {
      shapeId: s.shapeId,
      pontos: s.pontos,
      paradas: ps,
      tempos(faixa) {
        let r = cache.get(faixa);
        if (!r) {
          const v = vels.get(s.shapeId) ?? [];
          r = resolverTempos({
            paradas: ps,
            tempos: tempos.get(s.shapeId) ?? [],
            faixa,
            velocidadeTracadoMps:
              v.find((x) => x.faixaMin === faixa && x.n >= MIN_N_FAIXA)?.medianaMps ??
              v.find((x) => x.faixaMin === FAIXA_TODAS)?.medianaMps,
            velocidadeRedeMps: dados.velocidadeRedeMps,
          });
          cache.set(faixa, r);
        }
        return r;
      },
    });
  }
  return { tracado: (id) => tracados.get(id), velocidadeRedeMps: dados.velocidadeRedeMps };
}

/** Shapes are ~15 MB of polylines: page them so no single HTTP response is huge or slow. */
async function carregarTracados(db: Db, porPagina = 150) {
  const out: { shapeId: string; pontos: PontoTracado[] }[] = [];
  let depois = "";
  for (;;) {
    const pagina = await db
      .select({ shapeId: gtfsShapes.shapeId, pontos: gtfsShapes.pontos })
      .from(gtfsShapes)
      .where(gt(gtfsShapes.shapeId, depois))
      .orderBy(asc(gtfsShapes.shapeId))
      .limit(porPagina);
    out.push(...pagina);
    if (pagina.length < porPagina) return out;
    depois = pagina[pagina.length - 1].shapeId;
  }
}

/** Loads the whole network from Neon (a few seconds; do it once per process). */
export async function carregarRede(db: Db): Promise<Rede> {
  const [shapes, paradas, tempos, velocidades, rede] = await Promise.all([
    carregarTracados(db),
    db
      .select({ shapeId: gtfsShapeStops.shapeId, seq: gtfsShapeStops.seq, stopId: gtfsShapeStops.stopId, distM: gtfsShapeStops.distM })
      .from(gtfsShapeStops),
    db.select().from(trechoTempos),
    db.select().from(tracadoVelocidades),
    db.execute(
      sql`select percentile_cont(0.5) within group (order by mediana_mps) as v from tracado_velocidades where faixa_min = ${FAIXA_TODAS}`,
    ),
  ]);
  return montarRede({
    shapes,
    paradas,
    tempos,
    velocidades,
    velocidadeRedeMps: Number((rede.rows[0] as { v: number }).v),
  });
}

/** 15-min slot of an instant, in Rio local time (UTC−3, no DST). */
export function faixaLocal(ms: number) {
  const d = new Date(ms - 3 * 3_600_000);
  return faixaDoMinuto(d.getUTCHours() * 60 + d.getUTCMinutes());
}
