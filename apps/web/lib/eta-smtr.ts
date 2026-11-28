import { type Db, and, eq, gt, gtfsHeadways, inArray, lte, smtrFeeds } from "@repo/db";
import { type ContextoEtaAoVivo, type LeituraEtaAoVivo, type Rede, preverChegadaAoVivo } from "@repo/eta";
import type { ContextoOperacao } from "@repo/shared";
import { type EstadoFeed, qualidade } from "@repo/smtr";
import { catalogoSmtr } from "./catalogo-smtr";
import { posicoesAoVivoNoInstante } from "./posicoes-ao-vivo";

type Faixa = { dia: "util" | "sabado" | "domingo"; minutosDoDia: number };
const idLinha = (modal: string, routeId: string) => modal + ":" + routeId;

export async function prepararEtaSmtr(db: Db, operacao: ContextoOperacao, shapeIds: string[], faixa: Faixa) {
  const { gtfsVersao, instante } = operacao;
  const liberadas = new Set((process.env.SMTR_ETA_LINHAS ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  if (operacao.fonte !== "ao_vivo" || !gtfsVersao || !liberadas.size || !shapeIds.length) return null;
  const catalogo = await catalogoSmtr(db, gtfsVersao).catch(() => null);
  if (!catalogo) return null;
  const seg = faixa.minutosDoDia * 60;
  const [posicoes, feeds, frequencias] = await Promise.all([
    posicoesAoVivoNoInstante(db, gtfsVersao, instante),
    db.select().from(smtrFeeds),
    db.select({ shapeId: gtfsHeadways.shapeId }).from(gtfsHeadways).where(and(
      inArray(gtfsHeadways.shapeId, shapeIds), eq(gtfsHeadways.dia, faixa.dia),
      lte(gtfsHeadways.inicioS, seg), gt(gtfsHeadways.fimS, seg),
    )),
  ]);
  const formas = new Map(catalogo.formas.map((f) => [f.shapeId, f]));
  const shapes = new Set(frequencias.map((f) => f.shapeId));
  const context: ContextoEtaAoVivo = {
    instante, gtfsSha256: gtfsVersao,
    habilitada: (modal, routeId) => liberadas.has(idLinha(modal, routeId)),
    emServico: ({ shapeId, routeId, directionId }) => {
      const f = formas.get(shapeId);
      return shapes.has(shapeId) && f?.routeId === routeId && f.directionId === directionId;
    },
    fonteAtual(modal) {
      const e = feeds.find((f) => f.modal === modal)?.estado as EstadoFeed | undefined;
      return e?.versaoGtfs === gtfsVersao && e.ultimoSucesso !== null && e.ultimoSucesso <= instante &&
        qualidade(e, instante) === "atual";
    },
  };
  const alvo = new Set(shapeIds);
  const leituras: LeituraEtaAoVivo[] = [];
  for (const p of posicoes) {
    if (!p.shapeId || !alvo.has(p.shapeId) || (p.vinculo !== "trip_id" && p.vinculo !== "linha_sentido")) continue;
    const f = formas.get(p.shapeId);
    if (!f || (p.routeId !== null && p.routeId !== f.routeId) || !liberadas.has(idLinha(p.modal, f.routeId))) continue;
    const directionId = p.sentido === "0" ? 0 : p.sentido === "1" ? 1 : null;
    leituras.push({
      gtfsSha256: gtfsVersao,
      posicao: {
        id: p.idVeiculo, idVeiculo: p.idVeiculo, fonte: p.modal, lat: p.latitude, lon: p.longitude,
        routeId: p.routeId, tripId: p.tripId, directionId, velocidadeKmh: p.velocidade, rumo: p.rumo,
        observadoEm: p.registradoEm.getTime(), recebidoEm: p.instante.getTime(), publicadoEm: p.publicadoEm.getTime(),
      },
      vinculo: {
        estado: p.vinculo === "trip_id" ? "trip" : "linha_sentido", shapeId: f.shapeId,
        routeId: f.routeId, directionId, linha: f.linha,
      },
    });
  }
  return {
    prever(rede: Rede, stopId: string, uso: "embarque" | "desembarque") {
      return leituras.flatMap((l) => {
        const idVeiculo = l.posicao.id;
        const r = preverChegadaAoVivo(context, rede, [l], { idVeiculo, stopId, uso });
        return r.estado === "previsto" ? [{ idVeiculo, ...r.previsao }] : [];
      });
    },
  };
}
