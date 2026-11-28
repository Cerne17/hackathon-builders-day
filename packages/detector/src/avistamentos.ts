import { distanciaPlanaM } from "./geo";
import type { Gtfs } from "./gtfs";

/** ~220 m cells: a stop's neighbours are in its cell or the 8 around it. */
const CELULA_GRAUS = 0.002;
const celula = (lat: number, lon: number) => `${Math.floor(lat / CELULA_GRAUS)}|${Math.floor(lon / CELULA_GRAUS)}`;

type PontoIndexado = { stopId: string; lat: number; lon: number; servicos: Set<string> };

/**
 * Remembers which vehicles of each line were seen near each stop, and when.
 * Used to double-check a headway gap: if another bus of the line was right
 * at the stop during the gap, a passage was missed and there is no gap.
 */
export function criarAvistamentos(gtfs: Gtfs, raioM: number) {
  const grade = new Map<string, PontoIndexado[]>();
  const porId = new Map<string, PontoIndexado>();
  for (const tr of gtfs.tracados.values()) {
    for (const p of tr.pontos) {
      let pi = porId.get(p.stopId);
      if (!pi) {
        pi = { stopId: p.stopId, lat: p.lat, lon: p.lon, servicos: new Set() };
        porId.set(p.stopId, pi);
        const c = celula(p.lat, p.lon);
        let l = grade.get(c);
        if (!l) grade.set(c, (l = []));
        l.push(pi);
      }
      pi.servicos.add(tr.servico);
    }
  }

  const pontosDoTracado = new Map<string, Set<string>>();
  for (const tr of gtfs.tracados.values()) pontosDoTracado.set(tr.shapeId, new Set(tr.pontos.map((p) => p.stopId)));

  /** `servico|stopId` → sightings, time-ordered as fed. */
  const vistos = new Map<string, { t: number; idVeiculo: string; shapeId: string | null }[]>();

  return {
    /** Records a reading of a vehicle of `servico` (any shape, or none). */
    registrar(servico: string, idVeiculo: string, shapeId: string | null, lat: number, lon: number, t: number) {
      const shape = shapeId && gtfs.tracados.has(shapeId) ? shapeId : null;
      const la = Math.floor(lat / CELULA_GRAUS);
      const lo = Math.floor(lon / CELULA_GRAUS);
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          for (const p of grade.get(`${la + i}|${lo + j}`) ?? []) {
            if (!p.servicos.has(servico) || distanciaPlanaM(lat, lon, p.lat, p.lon) > raioM) continue;
            const k = `${servico}|${p.stopId}`;
            let l = vistos.get(k);
            if (!l) vistos.set(k, (l = []));
            l.push({ t, idVeiculo, shapeId: shape });
          }
        }
      }
    },

    /** Records a passage computed with looser rules than the official ones (see LIMIARES.buraco). */
    registrarPassagem(servico: string, idVeiculo: string, shapeId: string, stopId: string, t: number) {
      const k = `${servico}|${stopId}`;
      let l = vistos.get(k);
      if (!l) vistos.set(k, (l = []));
      l.push({ t, idVeiculo, shapeId });
    },

    /**
     * Vehicles of the line seen near the stop strictly between t0 and t1,
     * except `excluir`. Only readings on a shape that serves this stop, or
     * with no known shape, count: a bus of the same line going the other way
     * may pass right across the street.
     */
    entre(servico: string, stopId: string, t0: number, t1: number, excluir: string[]): string[] {
      const out = new Set<string>();
      for (const v of vistos.get(`${servico}|${stopId}`) ?? []) {
        if (v.shapeId != null && !pontosDoTracado.get(v.shapeId)?.has(stopId)) continue;
        if (v.t > t0 && v.t < t1 && !excluir.includes(v.idVeiculo)) out.add(v.idVeiculo);
      }
      return [...out].sort();
    },
  };
}
