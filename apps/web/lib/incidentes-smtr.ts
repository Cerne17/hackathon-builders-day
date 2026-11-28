import {
  type Db, and, asc, eq, gt, gte, gtfsHeadways, gtfsShapeStops, gtfsStops, inArray, lt,
  posicoesAoVivo, smtrDetectorCursores, smtrFeeds, sql,
} from "@repo/db";
import { criarPolilinha, detectarAoVivo, type ColetaDetectorAoVivo, type Gtfs, type Tracado } from "@repo/detector";
import type { ContextoOperacao } from "@repo/shared";
import { qualidade, type EstadoFeed } from "@repo/smtr";
import { catalogoSmtr } from "./catalogo-smtr";
import { horaLocal } from "./passageiro";

const JANELA_MS = 30 * 60_000;
const PRIMEIRA_EXECUCAO_MS = 5 * 60_000;

/** Operator-triggered detection on persisted readings. Agent calls stay separate. */
export async function detectarIncidentesSmtr(db: Db, contexto: ContextoOperacao) {
  const { gtfsVersao, instante: T } = contexto;
  if (contexto.fonte !== "ao_vivo" || !gtfsVersao) return;
  const configuradas = new Set((process.env.SMTR_INCIDENTES_LINHAS ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  if (!configuradas.size) return;
  const [catalogo, feeds] = await Promise.all([catalogoSmtr(db, gtfsVersao).catch(() => null), db.select().from(smtrFeeds)]);
  if (!catalogo) return;
  const { dia } = horaLocal(T);
  for (const modal of ["onibus", "brt"] as const) {
    const feed = feeds.find((f) => f.modal === modal)?.estado as EstadoFeed | undefined;
    if (feed?.versaoGtfs !== gtfsVersao || feed.ultimoSucesso === null || feed.ultimoSucesso > T || qualidade(feed, T) !== "atual") continue;
    const formas = catalogo.formas.filter((f) => configuradas.has(modal + ":" + f.routeId));
    if (!formas.length) continue;
    const shapeIds = formas.map((f) => f.shapeId);
    const routeIds = [...new Set(formas.map((f) => f.routeId))];
    const desde = new Date(T - JANELA_MS);
    const [linhas, stops, frequencias, cursores] = await Promise.all([
      db.select().from(posicoesAoVivo).where(and(
        eq(posicoesAoVivo.modal, modal), eq(posicoesAoVivo.versaoGtfs, gtfsVersao),
        inArray(posicoesAoVivo.routeId, routeIds), gte(posicoesAoVivo.instante, desde), lt(posicoesAoVivo.instante, new Date(T)),
      )).orderBy(asc(posicoesAoVivo.instante)),
      db.select({ shapeId: gtfsShapeStops.shapeId, seq: gtfsShapeStops.seq, stopId: gtfsStops.stopId,
        nome: gtfsStops.stopName, lat: gtfsStops.lat, lon: gtfsStops.lon, dist: gtfsShapeStops.distM })
        .from(gtfsShapeStops).innerJoin(gtfsStops, eq(gtfsShapeStops.stopId, gtfsStops.stopId))
        .where(inArray(gtfsShapeStops.shapeId, shapeIds)).orderBy(asc(gtfsShapeStops.seq)),
      db.select().from(gtfsHeadways).where(and(
        inArray(gtfsHeadways.shapeId, shapeIds), eq(gtfsHeadways.dia, dia), gt(gtfsHeadways.headwayS, 0),
      )),
      db.select().from(smtrDetectorCursores).where(and(eq(smtrDetectorCursores.modal, modal), eq(smtrDetectorCursores.gtfsVersao, gtfsVersao))),
    ]);

    const gtfs: Gtfs = { tracados: new Map(), tracadosPorServico: new Map() };
    for (const forma of formas) {
      const t: Tracado = {
        shapeId: forma.shapeId, servico: forma.linha, directionId: forma.directionId, destino: "",
        linha: criarPolilinha(forma.pontos.map(([lon, lat]) => ({ lat, lon }))),
        pontos: stops.filter((p) => p.shapeId === forma.shapeId),
        duracaoViagemS: null,
        frequencias: frequencias.filter((f) => f.shapeId === forma.shapeId).map((f) => ({
          inicioS: f.inicioS, fimS: f.fimS, intervaloS: f.headwayS,
        })),
      };
      gtfs.tracados.set(t.shapeId, t);
      gtfs.tracadosPorServico.set(t.servico, [...(gtfs.tracadosPorServico.get(t.servico) ?? []), t]);
    }
    type Leitura = Extract<ColetaDetectorAoVivo, { estado: "atual" }>["leituras"][number];
    const porColeta = new Map<number, Leitura[]>();
    for (const p of linhas) {
      const recebidoEm = p.instante.getTime();
      const leituras = porColeta.get(recebidoEm) ?? [];
      const confirmado = p.vinculo === "trip_id" || p.vinculo === "linha_sentido";
      const candidato = p.vinculo === "fora_tracado" ? p.shapeCandidatoId : null;
      leituras.push({
        vinculo: confirmado ? "confirmado" : candidato ? "candidato_desvio" : "sem_vinculo",
        posicao: {
          idVeiculo: p.idVeiculo, servico: p.servico, sentido: p.sentido, shapeId: confirmado ? p.shapeId : candidato,
          lat: p.latitude, lon: p.longitude, velocidade: p.velocidade,
          registradoEm: p.registradoEm.getTime(), recebidoEm,
        },
      });
      porColeta.set(recebidoEm, leituras);
    }
    const cursorAnterior = cursores[0]?.processadoAte.getTime() ?? T - PRIMEIRA_EXECUCAO_MS;
    const r = detectarAoVivo({ fonte: modal, gtfsSha256: gtfsVersao, ate: T, processadoAte: cursorAnterior, gtfs },
      [...porColeta].map(([recebidaEm, leituras]) => ({ fonte: modal, gtfsSha256: gtfsVersao, recebidaEm, estado: "atual", leituras })));
    if (r.processadoAte === null || r.processadoAte <= cursorAnterior) continue;
    const dados = r.eventos.flatMap((e) => {
      const rotas = new Set(formas.filter((f) => f.linha === e.servico).map((f) => f.routeId));
      const [routeIdSmtr] = rotas;
      if (rotas.size !== 1) return [];
      return [{
        ...e, idEvento: `smtr-${modal}-${gtfsVersao}-${e.idEvento}`, routeIdSmtr,
      }];
    });
    // Cursor and events commit together, including batches with no events.
    // A duplicate batch cannot overwrite a newer cursor or republish an event.
    await db.execute(sql`
      with avanco as (
        insert into smtr_detector_cursores (modal, gtfs_versao, processado_ate)
        values (${modal}, ${gtfsVersao}, ${new Date(r.processadoAte)})
        on conflict (modal, gtfs_versao) do update set processado_ate = excluded.processado_ate
        where smtr_detector_cursores.processado_ate < excluded.processado_ate
        returning 1
      )
      insert into eventos (id_evento, detectado_em, tipo, servico, id_veiculo, stop_id, descricao, evidencia,
        confianca, modelo_detector, fonte, modal_smtr, gtfs_versao, route_id_smtr)
      select x."idEvento", x."detectadoEm", x.tipo, x.servico, x."idVeiculo", x."stopId", x.descricao,
        x.evidencia, x.confianca, x."modeloDetector", 'ao_vivo', ${modal}, ${gtfsVersao}, x."routeIdSmtr"
      from jsonb_to_recordset(${JSON.stringify(dados)}::jsonb) as x("idEvento" text, "detectadoEm" timestamptz,
        tipo tipo_evento, servico text, "idVeiculo" text, "stopId" text, descricao text, evidencia text, confianca real,
        "modeloDetector" text, "routeIdSmtr" text)
      where exists (select 1 from avanco)
      on conflict (id_evento) do nothing
    `);
  }
}
