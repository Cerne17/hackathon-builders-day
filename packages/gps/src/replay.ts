import type { Posicao } from "./tipos";

/** A vehicle's last valid position as seen at a given instant. */
export type PosicaoNoInstante = Posicao & {
  /** Seconds between the reading and the snapshot instant ("GPS mudo há X min"). */
  idadeS: number;
};

export type Snapshot = { instante: number; posicoes: PosicaoNoInstante[] };

/** Vehicles silent for longer than this drop off the map. */
export const IDADE_MAXIMA_MS = 30 * 60 * 1000;

const MINUTO_MS = 60_000;

/**
 * Builds per-minute snapshots while a GPS file is read in order.
 *
 * Availability rule (docs/evento/mobilidade/README.md): at instant T a record
 * is known only if its `datetime` is before T **and** it was received in a
 * minute before T. Records that fail it wait in `pendentes` until a later
 * snapshot can show them.
 */
export function criarReplay() {
  const ultima = new Map<string, Posicao>();
  let pendentes: Posicao[] = [];

  const absorver = (p: Posicao) => {
    const ant = ultima.get(p.idVeiculo);
    if (!ant || p.registradoEm > ant.registradoEm) ultima.set(p.idVeiculo, p);
  };

  return {
    /** Adds a cleaned position (any order inside a minute). */
    adicionar(p: Posicao) {
      pendentes.push(p);
    },

    /** The state of the fleet at instant T (epoch ms, on a minute boundary). */
    snapshot(instante: number): Snapshot {
      const ainda: Posicao[] = [];
      for (const p of pendentes) {
        if (p.recebidoEm < instante && p.registradoEm < instante) absorver(p);
        else ainda.push(p);
      }
      pendentes = ainda;

      const posicoes: PosicaoNoInstante[] = [];
      for (const p of ultima.values()) {
        const idade = instante - p.registradoEm;
        if (idade <= IDADE_MAXIMA_MS) posicoes.push({ ...p, idadeS: Math.round(idade / 1000) });
      }
      return { instante, posicoes };
    },
  };
}

/** Floors an instant to its minute: the snapshot that may be shown at that time. */
export function minutoDoInstante(t: number): number {
  return Math.floor(t / MINUTO_MS) * MINUTO_MS;
}
