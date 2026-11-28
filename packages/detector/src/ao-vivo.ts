import type { FonteAoVivo, Posicao } from "@repo/gps";
import { criarDetector, type OpcoesDetector } from "./detector";
import type { Evento } from "./evento";

export const INTERVALO_MAX_COLETAS_MS = 90_000;
export const AQUECIMENTO_MS = 10 * 60_000;

type LeituraDetector = {
  posicao: Posicao;
  /** Off-shape evidence is admissible only after a verified on-shape reading. */
  vinculo: "confirmado" | "candidato_desvio" | "sem_vinculo";
};

export type ColetaDetectorAoVivo = {
  fonte: FonteAoVivo;
  gtfsSha256: string;
  /** Collector watermark, in UTC milliseconds. */
  recebidaEm: number;
} & (
  | { estado: "atual"; leituras: readonly LeituraDetector[] }
  | { estado: "indisponivel" | "antigo" }
);

/** State recovered from the retained collections before processing a new batch. */
export function detectarAoVivo(
  opts: Pick<OpcoesDetector, "gtfs" | "referencia" | "limiares"> & {
    fonte: FonteAoVivo;
    gtfsSha256: string;
    ate: number;
    /** Last collection persisted atomically with its derived events. */
    processadoAte: number | null;
  },
  coletas: readonly ColetaDetectorAoVivo[],
) {
  if (!/^[0-9a-f]{64}$/.test(opts.gtfsSha256) || !Number.isFinite(opts.ate) ||
      (opts.processadoAte !== null && (!Number.isFinite(opts.processadoAte) || opts.processadoAte > opts.ate))) {
    throw new Error("Cursor, instante ou catálogo inválido para detecção ao vivo.");
  }
  const eventos: Evento[] = [];
  let cursor = opts.processadoAte;
  let desde: number | null = null;
  let ultima: number | null = null;
  let detector: ReturnType<typeof criarDetector> | null = null;
  const ultimaConfirmada = new Map<string, Posicao>();
  const observacoes = coletas.filter((c) => c.fonte === opts.fonte && Number.isFinite(c.recebidaEm) && c.recebidaEm < opts.ate)
    .sort((a, b) => a.recebidaEm - b.recebidaEm);

  for (const c of observacoes) {
    if (c.recebidaEm === ultima) continue;
    if (cursor === null || c.recebidaEm > cursor) cursor = c.recebidaEm;
    const lacuna = ultima === null || c.recebidaEm - ultima > INTERVALO_MAX_COLETAS_MS;
    ultima = c.recebidaEm;
    if (c.estado !== "atual" || c.gtfsSha256 !== opts.gtfsSha256 || !c.leituras.length) {
      desde = null;
      detector = null;
      continue;
    }
    if (lacuna || !detector || desde === null) {
      desde = c.recebidaEm;
      ultimaConfirmada.clear();
      detector = criarDetector({
        gtfs: opts.gtfs, referencia: opts.referencia, limiares: opts.limiares,
        fonte: `GTFS-Realtime SMTR ${opts.fonte} · GTFS ${opts.gtfsSha256}`,
        // A live feed failure is insufficient evidence of a missing vehicle or trip.
        tiposHabilitados: ["comboio", "desvio"],
        guardarEventos: false,
      });
    }
    for (const { posicao: p, vinculo } of c.leituras) {
      if ((!p.idVeiculo.startsWith(opts.fonte + ":") && !p.idVeiculo.startsWith("smtr:" + opts.fonte + ":")) || !p.shapeId || !p.servico ||
          p.registradoEm > c.recebidaEm || p.recebidoEm > c.recebidaEm || p.recebidoEm < p.registradoEm) continue;
      const tr = opts.gtfs.tracados.get(p.shapeId);
      if (tr?.servico !== p.servico || vinculo === "sem_vinculo") continue;
      const confirmada = ultimaConfirmada.get(p.idVeiculo);
      if (vinculo === "confirmado") {
        if (!confirmada || p.registradoEm > confirmada.registradoEm) ultimaConfirmada.set(p.idVeiculo, p);
      } else if (confirmada?.shapeId !== p.shapeId || confirmada.servico !== p.servico ||
          p.registradoEm - confirmada.registradoEm > AQUECIMENTO_MS) continue;
      detector.adicionar(p);
    }
    const deteccoes = detector.avancar(c.recebidaEm + 1);
    if (c.recebidaEm - desde >= AQUECIMENTO_MS && (opts.processadoAte === null || c.recebidaEm > opts.processadoAte)) {
      const detectadoEm = new Date(c.recebidaEm).toISOString();
      eventos.push(...deteccoes.map((evento) => ({ ...evento, detectadoEm })));
    }
  }
  const estado = ultima === null || opts.ate - ultima > INTERVALO_MAX_COLETAS_MS || desde === null
    ? "indisponivel"
    : ultima - desde < AQUECIMENTO_MS ? "aquecendo" : "atual";
  return { fonte: opts.fonte, gtfsSha256: opts.gtfsSha256, estado, processadoAte: cursor, eventos } as const;
}
