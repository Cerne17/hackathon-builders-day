import { and, createDb, eq, gtfsRoutes, gtfsShapes, intervaloPlanejado, pontosDoTracado, posicoesReplay } from "@repo/db";
import { minutoDoInstante, motivoVinculoInvalido } from "@repo/gps";
import { GPS_MUDO_S, consultaChegadas } from "@repo/shared";
import { z } from "zod";
import { erroConsulta, horaLocal, instanteDaConsulta } from "@/lib/passageiro";

/** Keeps about one vertex every `passoM` meters: plenty for drawing, far less JSON. */
function simplificar(pontos: [number, number, number][], passoM = 25): [number, number][] {
  const out: [number, number][] = [];
  let ultimo = -Infinity;
  pontos.forEach(([lon, lat, d], i) => {
    if (d - ultimo >= passoM || i === pontos.length - 1) {
      out.push([lon, lat]);
      ultimo = d;
    }
  });
  return out;
}

/**
 * GET /api/linhas/:shapeId?t=<ISO>
 * One line direction: polyline, stops in order, vehicles on it at `t`
 * (default: simulated clock) and the planned headway.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/linhas/[id]">) {
  const { id } = await ctx.params;
  const q = consultaChegadas.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return erroConsulta(z.treeifyError(q.error));

  const db = createDb();
  const [shape] = await db
    .select({
      shapeId: gtfsShapes.shapeId,
      linha: gtfsRoutes.shortName,
      nome: gtfsRoutes.longName,
      destino: gtfsShapes.headsign,
      cor: gtfsRoutes.color,
      pontos: gtfsShapes.pontos,
    })
    .from(gtfsShapes)
    .innerJoin(gtfsRoutes, eq(gtfsShapes.routeId, gtfsRoutes.routeId))
    .where(eq(gtfsShapes.shapeId, id))
    .limit(1);
  if (!shape) return Response.json({ erro: "Linha não encontrada" }, { status: 404 });

  const T = await instanteDaConsulta(db, q.data.t);
  const { dia, minutosDoDia } = horaLocal(T);
  const [pontos, veiculos, intervalo] = await Promise.all([
    pontosDoTracado(db, id),
    db
      .select({
        idVeiculo: posicoesReplay.idVeiculo,
        servico: posicoesReplay.servico,
        lat: posicoesReplay.latitude,
        lon: posicoesReplay.longitude,
        idadeS: posicoesReplay.idadeS,
      })
      .from(posicoesReplay)
      .where(and(eq(posicoesReplay.instante, new Date(minutoDoInstante(T))), eq(posicoesReplay.shapeId, id))),
    intervaloPlanejado(db, { shapeId: id, dia, segundosDoDia: minutosDoDia * 60 }),
  ]);

  return Response.json({
    instante: new Date(T).toISOString(),
    shapeId: shape.shapeId,
    linha: shape.linha,
    nome: shape.nome,
    destino: shape.destino,
    cor: shape.cor,
    tracado: simplificar(shape.pontos),
    pontos: pontos.map((p) => ({ seq: p.seq, stopId: p.stopId, nome: p.stopName, lat: p.lat, lon: p.lon })),
    veiculos: veiculos
      .filter((v) => motivoVinculoInvalido(v, shape) === null)
      .map(({ idVeiculo, lat, lon, idadeS }) => ({ idVeiculo, lat, lon, idadeS, gpsMudo: idadeS > GPS_MUDO_S })),
    intervaloMin: intervalo === null ? null : Math.round(intervalo / 60),
  });
}
