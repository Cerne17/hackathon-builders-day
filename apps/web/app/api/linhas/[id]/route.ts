import { createDb, eq, gtfsRoutes, gtfsShapes, intervaloPlanejado, pontosDoTracado } from "@repo/db";
import { motivoVinculoInvalido } from "@repo/gps";
import { GPS_MUDO_S, consultaChegadas } from "@repo/shared";
import { z } from "zod";
import { preverChegada } from "@repo/eta";
import { prepararEtaSmtr } from "@/lib/eta-smtr";
import { erroConsulta, horaLocal, redeEta, trilhasRecentes } from "@/lib/passageiro";
import { leituraPosicoes } from "@/lib/posicoes";
import { contextoDaConsulta } from "@/lib/relogio";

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
 * One line direction: polyline, stops in order with the next bus ETA at each
 * (level 1 engine), vehicles on it at `t` (default: simulated clock) and the
 * planned headway.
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

  const contexto = await contextoDaConsulta(db, q.data.t);
  const T = contexto.instante;
  const faixa = horaLocal(T);
  const { dia, minutosDoDia } = faixa;
  const [pontos, veiculos, intervalo, rede] = await Promise.all([
    pontosDoTracado(db, id),
    leituraPosicoes(db).frota(contexto, [id]).then(ps => ps.filter(p => contexto.fonte !== "ao_vivo" || p.idadeS <= 600).map(p => ({ idVeiculo: p.idVeiculo, servico: p.servico,
      modal: p.modal ?? "onibus", registradoEm: p.registradoEm.toISOString(), lat: p.latitude, lon: p.longitude, idadeS: p.idadeS }))),
    intervaloPlanejado(db, { shapeId: id, dia, segundosDoDia: minutosDoDia * 60 }),
    redeEta(db, [id]),
  ]);

  const veiculosDaLinha = veiculos.filter((v) => motivoVinculoInvalido(v, shape) === null);

  // A vehicle must belong to the line to appear on the map or contribute its ETA.
  const proximo = new Map<string, number>();
  const registrar = (stopId: string, chegada: number) => {
    if (chegada < (proximo.get(stopId) ?? Infinity)) proximo.set(stopId, chegada);
  };
  if (contexto.fonte === "ao_vivo") {
    const eta = await prepararEtaSmtr(db, contexto, [id], faixa).catch(() => null);
    for (const p of pontos) {
      for (const prev of eta?.prever(rede, p.stopId, "embarque") ?? []) registrar(p.stopId, prev.chegada);
    }
  } else {
    const trilhas = await trilhasRecentes(db, [id], contexto);
    for (const { idVeiculo } of veiculosDaLinha) {
      const trilha = trilhas.get(idVeiculo);
      if (!trilha) continue;
      for (const p of pontos) {
        const prev = preverChegada(rede, trilha, p.stopId, T, { somenteEmbarque: true });
        if (prev) registrar(p.stopId, prev.chegada);
      }
    }
  }

  return Response.json({
    fonte: contexto.fonte, instante: new Date(T).toISOString(),
    shapeId: shape.shapeId,
    linha: shape.linha,
    nome: shape.nome,
    destino: shape.destino,
    cor: shape.cor,
    tracado: simplificar(shape.pontos),
    pontos: pontos.map((p) => {
      const c = proximo.get(p.stopId);
      return {
        seq: p.seq,
        stopId: p.stopId,
        nome: p.stopName,
        lat: p.lat,
        lon: p.lon,
        proximoMin: c === undefined ? null : Math.max(0, Math.round((c - T) / 60_000)),
      };
    }),
    veiculos: veiculosDaLinha.map(({ idVeiculo, lat, lon, idadeS, modal, registradoEm }) => ({ idVeiculo, lat, lon, idadeS, modal, registradoEm, gpsMudo: idadeS > (contexto.fonte === "ao_vivo" ? 120 : GPS_MUDO_S) })),
    intervaloMin: intervalo === null ? null : Math.round(intervalo / 60),
  });
}
