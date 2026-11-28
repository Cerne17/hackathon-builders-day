import { frotaAoVivo as frotaLegada } from "./ao-vivo-legado";
import type { Db } from "@repo/db";
import type { FonteAoVivo, PosicaoAoVivo } from "@repo/gps";
import { qualidade, type EstadoFeed } from "@repo/smtr";
import { smtrFeeds } from "@repo/db";
import { leituraPosicoes } from "./posicoes";

export const INTERVALO_COLETA_MS = 30_000;
export const GPS_ATUAL_S = 120;
export const GPS_RETIRAR_S = 600;
export type EstadoFonte = "atual" | "antigo" | "indisponivel";
export type VeiculoAoVivo = Pick<PosicaoAoVivo, "id" | "fonte" | "idVeiculo" | "lat" | "lon" | "routeId" | "directionId" | "velocidadeKmh" | "rumo"> & {
  linha: string | null; observadoEm: string | null; idadeS: number | null; atual: boolean;
};
export type FonteResumo = { fonte: FonteAoVivo; estado: EstadoFonte; ultimaColetaOk: string | null;
  publicadoEm: string | null; erro: string | null; veiculos: number };
const iso = (ms: number | null | undefined) => ms ? new Date(ms).toISOString() : null;

/** Explicit live map, same persisted cache as the operator/passenger source. No network acquisition. */
export async function frotaAoVivo(db: Db, fontes: FonteAoVivo[], agora: () => number = Date.now) {
  const t = agora(), versaoGtfs = process.env.SMTR_GTFS_VERSION ?? "";
  // Explicit rollout choice: preserve #146 until persistent collection is configured.
  // Once configured, failures never fall back to per-request acquisition.
  if (!versaoGtfs) return frotaLegada(db, fontes, agora);
  const [ps, feeds] = await Promise.all([
    leituraPosicoes(db).frota({ fonte: "ao_vivo", instante: t, versaoGtfs, revisao: 0 }),
    db.select().from(smtrFeeds),
  ]);
  const veiculos: VeiculoAoVivo[] = ps.filter(p => p.modal && fontes.includes(p.modal) && p.idadeS <= GPS_RETIRAR_S).map(p => ({
    id: p.idVeiculo, fonte: p.modal!, idVeiculo: p.idVeiculo.replace(/^smtr:(onibus|brt):/, ""),
    lat: p.latitude, lon: p.longitude, routeId: p.routeId ?? null, directionId: p.sentido === "0" ? 0 : p.sentido === "1" ? 1 : null,
    velocidadeKmh: p.velocidade, rumo: p.rumo ?? null, linha: p.servico, observadoEm: p.registradoEm.toISOString(), idadeS: p.idadeS, atual: p.idadeS <= GPS_ATUAL_S,
  }));
  const resumo: FonteResumo[] = fontes.map(fonte => {
    const salvo = feeds.find(f => f.modal === fonte)?.estado as EstadoFeed | undefined;
    const e = salvo?.versaoGtfs === versaoGtfs ? salvo : null;
    return { fonte, estado: qualidade(e, t), ultimaColetaOk: iso(e?.ultimoSucesso), publicadoEm: iso(e?.publicadoEm),
      erro: e?.erro ? "Falha na última coleta; preservada a última posição válida" : null,
      veiculos: veiculos.filter(v => v.fonte === fonte).length };
  });
  return { geradoEm: new Date(t).toISOString(), fontes: resumo, veiculos };
}
