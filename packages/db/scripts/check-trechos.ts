/** Acceptance check for issue #10: coverage and sample segments.   pnpm trechos:check */
import { existsSync } from "node:fs";
import { FAIXA_TODAS, createDb, sql, temposDoTracado } from "../src/index";

const localEnv = new URL("../../../apps/web/.env.local", import.meta.url);
if (!process.env.DATABASE_URL && existsSync(localEnv)) process.loadEnvFile(localEnv);
const db = createDb();

const cobertura = await db.execute(sql`
  with observados as (select distinct shape_id from trecho_tempos),
  seg as (
    select s.shape_id, s.seq from gtfs_shape_stops s
    join gtfs_shape_stops nxt on nxt.shape_id = s.shape_id and nxt.seq = s.seq + 1
    where s.shape_id in (select shape_id from observados)
  )
  select
    count(*) as trechos,
    count(*) filter (where f.n >= 3) as com_faixa_1030,
    count(*) filter (where (f.n is null or f.n < 3) and t.n >= 2) as so_todas,
    count(*) filter (where (f.n is null or f.n < 3) and (t.n is null or t.n < 2)) as fallback_velocidade
  from seg
  left join trecho_tempos f on f.shape_id = seg.shape_id and f.seq_de = seg.seq and f.faixa_min = 630
  left join trecho_tempos t on t.shape_id = seg.shape_id and t.seq_de = seg.seq and t.faixa_min = ${FAIXA_TODAS}`);
console.log("cobertura às 10h30, nos traçados que rodaram nos sábados do histórico:", cobertura.rows[0]);

// Three well-observed segments, for a hand/independent check against the CSV.
const amostra = (
  await db.execute(sql`
    select t.shape_id, t.seq_de, a.stop_id as de, b.stop_id as para, t.mediana_s, t.p10_s, t.p90_s, t.n
    from trecho_tempos t
    join gtfs_shape_stops a on a.shape_id = t.shape_id and a.seq = t.seq_de
    join gtfs_shape_stops b on b.shape_id = t.shape_id and b.seq = t.seq_de + 1
    where t.faixa_min = ${FAIXA_TODAS} and t.n between 40 and 60
    order by t.shape_id, t.seq_de limit 3`)
).rows;
console.log("amostra (todas as faixas):");
for (const r of amostra) console.log(" ", JSON.stringify(r));

const t = await temposDoTracado(db, { shapeId: "qtz4", minutosDoDia: 630 });
const total = t.reduce((s, x) => s + x.medianaS, 0);
const fontes = t.reduce<Record<string, number>>((a, x) => ({ ...a, [x.fonte]: (a[x.fonte] ?? 0) + 1 }), {});
console.log(`qtz4 (355, Praça Tiradentes → Penha) às 10h30: ${Math.round(total / 60)} min, fontes`, fontes);
