import type { FonteAoVivo, PosicaoAoVivo, Vinculo } from "@repo/gps";
import type { RegistroGps } from "./gps";
import { preverChegada, type Previsao } from "./motor";
import type { Rede } from "./rede";

type VinculoEta = Pick<Extract<Vinculo, { estado: "trip" | "linha_sentido" }>, "estado" | "shapeId" | "routeId" | "linha" | "directionId">;

export type LeituraEtaAoVivo = {
  posicao: PosicaoAoVivo;
  vinculo: VinculoEta | Extract<Vinculo, { estado: "recusado" }>;
  gtfsSha256: string;
};
type Motivo =
  | "sem_gps" | "fonte_indisponivel" | "veiculo_nao_identificado" | "gps_antigo"
  | "vinculo_recusado" | "gtfs_incompativel" | "linha_nao_habilitada"
  | "servico_incompativel" | "circular_sem_volta_confirmada" | "ponto_sem_previsao";
export type EtaAoVivo = { estado: "previsto"; previsao: Previsao } | { estado: "indisponivel"; motivo: Motivo };

export type ContextoEtaAoVivo = {
  instante: number;
  gtfsSha256: string;
  /** An allowlist by source and route, activated only after evaluation. */
  habilitada(fonte: FonteAoVivo, routeId: string): boolean;
  /** Check schedule validity and direction in this exact catalogue. */
  emServico(vinculo: VinculoEta, instante: number): boolean;
  fonteAtual(fonte: FonteAoVivo): boolean;
};

const IDADE_GPS_MAX_MS = 120_000;
const indisponivel = (motivo: Motivo): EtaAoVivo => ({ estado: "indisponivel", motivo });

/** One forecast policy for the live API, route planner, and trip assistant. */
export function preverChegadaAoVivo(
  contexto: ContextoEtaAoVivo,
  rede: Rede,
  leituras: readonly LeituraEtaAoVivo[],
  pedido: { idVeiculo: string | null; stopId: string; uso: "embarque" | "desembarque" },
): EtaAoVivo {
  const { instante: T, gtfsSha256 } = contexto;
  if (!pedido.idVeiculo) return indisponivel("veiculo_nao_identificado");

  const disponiveis = leituras.filter(({ posicao: p }) =>
    p.id === pedido.idVeiculo && p.recebidoEm <= T && (p.observadoEm === null || p.observadoEm <= T),
  );
  // Unknown observation time on a newly received reading must not refresh, or
  // silently give preference to an older validated position for that vehicle.
  const recente = disponiveis.sort((a, b) => {
    const x = a.posicao;
    const y = b.posicao;
    return (y.observadoEm ?? y.recebidoEm) - (x.observadoEm ?? x.recebidoEm) || y.recebidoEm - x.recebidoEm;
  })[0];
  const t = recente?.posicao.observadoEm;
  if (!recente || t == null) return indisponivel("sem_gps");
  const { posicao, vinculo } = recente;
  if (!contexto.fonteAtual(posicao.fonte)) return indisponivel("fonte_indisponivel");
  if (T - t > IDADE_GPS_MAX_MS) return indisponivel("gps_antigo");
  if (!/^[0-9a-f]{64}$/.test(gtfsSha256) || recente.gtfsSha256 !== gtfsSha256) return indisponivel("gtfs_incompativel");
  if (vinculo.estado === "recusado") return indisponivel("vinculo_recusado");
  if (!contexto.habilitada(posicao.fonte, vinculo.routeId)) return indisponivel("linha_nao_habilitada");
  if (vinculo.directionId === null || !contexto.emServico(vinculo, T)) return indisponivel("servico_incompativel");
  const tracado = rede.tracado(vinculo.shapeId);
  if (!tracado) return indisponivel("gtfs_incompativel");
  const pontos = tracado.paradas.map(({ stopId }) => stopId);
  if (new Set(pontos).size !== pontos.length) return indisponivel("circular_sem_volta_confirmada");

  const trilha: RegistroGps[] = [];
  const tempos = new Set<number>();
  for (const l of disponiveis) {
    const { posicao: p, vinculo: v } = l;
    if (p.observadoEm === null || tempos.has(p.observadoEm)) continue;
    tempos.add(p.observadoEm);
    if (l.gtfsSha256 !== gtfsSha256 || v.estado === "recusado" || v.shapeId !== vinculo.shapeId ||
        v.routeId !== vinculo.routeId || v.directionId !== vinculo.directionId) break;
    trilha.push({ t: p.observadoEm, minuto: p.recebidoEm, lat: p.lat, lon: p.lon, shapeId: v.shapeId, servico: v.linha });
  }
  trilha.reverse();
  const previsao = preverChegada(rede, trilha, pedido.stopId, T, {
    idadeMaxS: IDADE_GPS_MAX_MS / 1000,
    somenteEmbarque: pedido.uso === "embarque",
  });
  return previsao ? { estado: "previsto", previsao } : indisponivel("ponto_sem_previsao");
}
