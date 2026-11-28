import {
  criarIndiceGtfs, criarLimpador, distanciaM, LIMITES, normalizarFeed, vincular,
  type Posicao, type ViagemGtfs,
} from "@repo/gps";
import type { Catalogo, Modal, PosicaoSmtr, Snapshot, Vinculo } from "./tipos";

/** Uses the adapter delivered by #137; adds the persistent collector's stricter contract. */
export function decodificar(bytes: Uint8Array, modal: Modal, recebidoEm: number, catalogo: Catalogo, anteriores: Posicao[] = []): Snapshot {
  if (!Number.isFinite(recebidoEm) || !catalogo.versao) throw new Error("Contexto de coleta inválido");
  const feed = normalizarFeed(bytes, { fonte: modal, recebidoEm });
  if (!feed.ok) throw new Error(feed.erro === "antigo" ? "Feed fora da janela de atualização" : feed.erro === "incrementalidade" || feed.erro === "versao" ? "Cabeçalho não suportado" : feed.erro === "vazio" ? "Feed sem posições utilizáveis; preservar último snapshot" : `Feed inválido: ${feed.detalhe}`);
  if (feed.versao !== "2.0" || feed.publicadoEm === null) throw new Error("Cabeçalho exige GTFS-Realtime 2.0 FULL_DATASET com timestamp");
  const publicadoEm = feed.publicadoEm;
  if (publicadoEm > recebidoEm + 60_000) throw new Error("Feed fora da janela de atualização");
  const indice = criarIndiceGtfs({ versao: catalogo.versao,
    viagens: catalogo.viagens.map((v): ViagemGtfs => ({ ...v, directionId: v.directionId === 0 || v.directionId === 1 ? v.directionId : null })),
    linhas: new Map(catalogo.formas.map(f => [f.routeId, f.linha])),
    tracados: new Map(catalogo.formas.map(f => [f.shapeId, f.pontos])),
  });
  const descartes: Record<string, number> = { ...feed.contagem };
  delete descartes.aceito;
  const rejeitar = (r: string) => { descartes[r] = (descartes[r] ?? 0) + 1; };
  const ancoras = new Map(anteriores.map(p => [p.idVeiculo, p]));
  const limpar = criarLimpador(), posicoes: PosicaoSmtr[] = [];
  for (const p of feed.posicoes) {
    const t = p.observadoEm;
    if (t === null || !Number.isSafeInteger(t)) { rejeitar("campos_ausentes"); continue; }
    const idVeiculo = `smtr:${p.id}`, ant = ancoras.get(idVeiculo), dt = ant ? t - ant.registradoEm : null;
    if (dt !== null && dt < 0) { rejeitar("observacao_regrediu"); continue; }
    if (ant && dt !== null && ((dt === 0 && distanciaM(ant.lat, ant.lon, p.lat, p.lon) > 1) ||
      (dt > 0 && distanciaM(ant.lat, ant.lon, p.lat, p.lon) / dt * 3600 > LIMITES.saltoKmh))) {
      rejeitar("salto_impossivel"); continue;
    }
    const v = vincular(p, indice);
    const motivos: Record<string, Vinculo> = { sem_catalogo: "sem_tracado", sem_sentido: "sem_tracado",
      tracado_ambiguo: "ambiguo", linha_incompativel: "incompativel", longe_do_tracado: "fora_tracado" };
    const vinculo: Vinculo = v.estado === "recusado" ? motivos[v.motivo] : v.estado === "trip" ? "trip_id" : "linha_sentido";
    const pos = limpar.processar({ id_veiculo: idVeiculo, modo: modal, servico: v.estado === "recusado" ? p.routeId ? indice.linhas.get(p.routeId) ?? null : null : v.linha,
      sentido: p.directionId === null ? null : String(p.directionId), latitude: p.lat, longitude: p.lon,
      velocidade: p.velocidadeKmh, route_id: p.routeId, trip_id: p.tripId,
      shape_id: v.estado === "recusado" ? null : v.shapeId, direction_id: p.directionId, datetime: new Date(t).toISOString(),
    }, new Date(recebidoEm).toISOString());
    if (typeof pos === "string") { rejeitar(pos); continue; }
    const shapeCandidatoId = v.estado === "recusado" && v.motivo === "longe_do_tracado" ? v.shapeId ?? null : null;
    posicoes.push({ ...pos, rumo: p.rumo, modal, idOriginal: p.idVeiculo, routeId: p.routeId, tripId: p.tripId, shapeCandidatoId,
      directionId: p.directionId, publicadoEm, versaoGtfs: catalogo.versao, vinculo });
  }
  if (!posicoes.length) throw new Error("Feed sem posições utilizáveis; preservar último snapshot");
  return { modal, publicadoEm, recebidoEm, versaoGtfs: catalogo.versao, posicoes, descartes };
}
