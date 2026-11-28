/**
 * Shortest path by Bellman-Ford limited to k rounds (ADR 0007).
 *
 * Round r allows one more boarding than round r - 1 and only reads the
 * arrival times of round r - 1, so k really bounds the number of buses.
 * Instead of materializing every (board i, alight j) edge of a shape, each
 * round scans every shape touched by an improved stop in travel order,
 * carrying the best boarding point: the same relaxation as Bellman-Ford over
 * all ride edges, in linear time (the core of RAPTOR). Walk edges are relaxed
 * after the rides of each round and do not count towards k.
 */
import { type GrafoPronto, RAIO_PE_M, VELOCIDADE_PE_MPS, distanciaM } from "./grafo";

export const K_PADRAO = 4;
export const K_MAXIMO = 5;

export type Coordenada = { lat: number; lon: number };

export type PernaPe = {
  tipo: "pe";
  de: Coordenada & { stopId: string | null; nome: string };
  para: Coordenada & { stopId: string | null; nome: string };
  distM: number;
  duracaoS: number;
};

export type PernaOnibus = {
  tipo: "onibus";
  shapeId: string;
  linha: string;
  destino: string | null;
  /** Expected wait at the boarding stop (real ETA on the first boarding, else headway ÷ 2). */
  esperaS: number;
  /** Where the wait came from: the real bus ETA or the planned headway. */
  fonteEspera: "eta" | "intervalo";
  viagemS: number;
  /** Every stop from boarding to alighting, inclusive, for drawing on the map. */
  paradas: (Coordenada & { stopId: string; nome: string })[];
};

export type Perna = PernaPe | PernaOnibus;

export type Rota = {
  totalS: number;
  embarques: number;
  baldeacoes: number;
  aPeM: number;
  pernas: Perna[];
};

export type ResultadoRotas = {
  maisRapida: Rota | null;
  /** Present only when it differs from the fastest (fewer buses, slower). */
  menosBaldeacoes: Rota | null;
  /** Best route found with at most r buses, r = 1..k (null when none). */
  porRodada: (Rota | null)[];
};

export type OpcoesRota = {
  origem: Coordenada;
  destino: Coordenada;
  /** Max boardings (rounds). Default 4, capped at 5. */
  k?: number;
  /** Walk radius from origin / to destination, meters. */
  raioAcessoM?: number;
  /**
   * Wait for the first boarding from the real bus ETA (level 1). Gets the
   * shape, the stop and when the passenger reaches it (s after departure);
   * returns seconds to wait, or undefined to use headway ÷ 2.
   */
  esperaInicial?: (shapeId: string, stopId: string, chegadaS: number) => number | undefined;
};

type PaiOnibus = { tipo: "onibus"; t: number; de: number; ate: number; esperaS: number; fonte: "eta" | "intervalo" };
type PaiPe =
  | { tipo: "pe"; de: null; distM: number }
  | { tipo: "pe"; de: string; distM: number; chegadaOnibus: PaiOnibus };
type Pai = PaiOnibus | PaiPe;

const ORIGEM = null;

export function rotear(g: GrafoPronto, op: OpcoesRota): ResultadoRotas {
  const k = Math.min(K_MAXIMO, Math.max(1, op.k ?? K_PADRAO));
  const raioAcesso = op.raioAcessoM ?? RAIO_PE_M;

  const acesso = g.grade.proximos(op.origem.lat, op.origem.lon, raioAcesso);
  const saida = g.grade.proximos(op.destino.lat, op.destino.lon, raioAcesso);

  // tau[r]: best arrival (s after departure) with at most r buses.
  const tau: Map<string, number>[] = [new Map()];
  const pais: Map<string, Pai>[] = [new Map()];
  for (const a of acesso) {
    tau[0].set(a.stopId, a.distM / VELOCIDADE_PE_MPS);
    pais[0].set(a.stopId, { tipo: "pe", de: ORIGEM, distM: a.distM });
  }
  let marcados = new Set(acesso.map((a) => a.stopId));

  const melhorDestino: ({ totalS: number; stopId: string; r: number } | null)[] = [null];

  for (let r = 1; r <= k; r++) {
    const ant = tau[r - 1];
    const atual = new Map(ant);
    const pai = new Map<string, Pai>();
    tau.push(atual);
    pais.push(pai);

    // Shapes to scan, each from the first position where an improved stop appears.
    const inicio = new Map<number, number>();
    for (const s of marcados)
      for (const { t, i } of g.passagens.get(s) ?? []) {
        const j = inicio.get(t);
        if (j === undefined || i < j) inicio.set(t, i);
      }

    const porOnibus = new Map<string, { tempo: number; pai: PaiOnibus }>();
    for (const [t, i0] of inicio) {
      const tr = g.tracados[t];
      if (tr.intervaloS === null) continue;
      let abordo = Infinity;
      let embarque = -1;
      let espera = 0;
      let fonte: "eta" | "intervalo" = "intervalo";
      for (let i = i0; i < tr.paradas.length; i++) {
        if (i > i0 && abordo < Infinity) abordo += tr.tempoTrechoS[i - 1];
        const s = tr.paradas[i];
        if (abordo < (atual.get(s) ?? Infinity)) {
          const chegada: PaiOnibus = { tipo: "onibus", t, de: embarque, ate: i, esperaS: espera, fonte };
          atual.set(s, abordo);
          pai.set(s, chegada);
          porOnibus.set(s, { tempo: abordo, pai: chegada });
        }
        const chegou = ant.get(s);
        // An unchanged arrival was already considered with the correct boarding wait.
        if (marcados.has(s) && chegou !== undefined && i < tr.paradas.length - 1) {
          const eta = r === 1 ? op.esperaInicial?.(tr.shapeId, s, chegou) : undefined;
          const w = eta ?? tr.intervaloS / 2;
          if (chegou + w < abordo) {
            abordo = chegou + w;
            embarque = i;
            espera = w;
            fonte = eta === undefined ? "intervalo" : "eta";
          }
        }
      }
    }

    // Use arrivals by bus as the fixed starting points for walks in this round.
    // A walk can improve another stop without changing the starting point of a walk from it.
    const porPe = new Set<string>();
    for (const [s, { tempo, pai: chegadaOnibus }] of porOnibus) {
      for (const v of g.vizinhos.get(s) ?? []) {
        const cand = tempo + v.distM / VELOCIDADE_PE_MPS;
        if (cand < (atual.get(v.stopId) ?? Infinity)) {
          atual.set(v.stopId, cand);
          pai.set(v.stopId, { tipo: "pe", de: s, distM: v.distM, chegadaOnibus });
          porPe.add(v.stopId);
        }
      }
    }

    let melhor: { totalS: number; stopId: string; r: number } | null = melhorDestino[r - 1];
    for (const sa of saida) {
      const ch = atual.get(sa.stopId);
      if (ch === undefined) continue;
      const total = ch + sa.distM / VELOCIDADE_PE_MPS;
      if (!melhor || total < melhor.totalS - 1e-9) melhor = { totalS: total, stopId: sa.stopId, r };
    }
    melhorDestino.push(melhor);

    marcados = new Set([...porOnibus.keys(), ...porPe]);
    if (marcados.size === 0) {
      for (let q = r + 1; q <= k; q++) melhorDestino.push(melhor);
      break;
    }
  }

  const reconstruir = (alvo: { totalS: number; stopId: string; r: number }): Rota => {
    const invertidas: Perna[] = [];
    const pontoDe = (stopId: string) => {
      const p = g.pontos.get(stopId)!;
      return { stopId, nome: p.nome, lat: p.lat, lon: p.lon };
    };
    const destinoFinal = { stopId: null, nome: "Destino", ...op.destino };
    const ultimo = saida.find((s) => s.stopId === alvo.stopId)!;
    if (ultimo.distM > 0)
      invertidas.push({
        tipo: "pe",
        de: pontoDe(alvo.stopId),
        para: destinoFinal,
        distM: ultimo.distM,
        duracaoS: ultimo.distM / VELOCIDADE_PE_MPS,
      });

    let s = alvo.stopId;
    let r = alvo.r;
    let chegadaOnibus: PaiOnibus | undefined;
    for (let guarda = 0; guarda < 4 * K_MAXIMO + 4; guarda++) {
      if (!chegadaOnibus) while (r > 0 && !pais[r].has(s)) r--;
      const p: Pai = chegadaOnibus ?? pais[r].get(s)!;
      chegadaOnibus = undefined;
      if (p.tipo === "pe") {
        const de = p.de === ORIGEM ? { stopId: null, nome: "Origem", ...op.origem } : pontoDe(p.de);
        if (p.distM > 0)
          invertidas.push({ tipo: "pe", de, para: pontoDe(s), distM: p.distM, duracaoS: p.distM / VELOCIDADE_PE_MPS });
        if (p.de === ORIGEM) break;
        s = p.de;
        chegadaOnibus = p.chegadaOnibus;
        continue;
      }
      const tr = g.tracados[p.t];
      let viagemS = 0;
      for (let i = p.de; i < p.ate; i++) viagemS += tr.tempoTrechoS[i];
      invertidas.push({
        tipo: "onibus",
        shapeId: tr.shapeId,
        linha: tr.linha,
        destino: tr.destino,
        esperaS: p.esperaS,
        fonteEspera: p.fonte,
        viagemS,
        paradas: tr.paradas.slice(p.de, p.ate + 1).map(pontoDe),
      });
      s = tr.paradas[p.de];
      r -= 1;
    }

    const pernas = invertidas.reverse();
    const embarques = pernas.filter((x) => x.tipo === "onibus").length;
    return {
      totalS: alvo.totalS,
      embarques,
      baldeacoes: Math.max(0, embarques - 1),
      aPeM: pernas.reduce((acc, x) => acc + (x.tipo === "pe" ? x.distM : 0), 0),
      pernas,
    };
  };

  const porRodada = melhorDestino.slice(1).map((m) => (m ? reconstruir(m) : null));
  const validas = porRodada.filter((x): x is Rota => x !== null);
  const maisRapida = validas.reduce<Rota | null>((a, b) => (!a || b.totalS < a.totalS - 1e-9 ? b : a), null);
  const minEmbarques = validas.reduce<Rota | null>(
    (a, b) => (!a || b.embarques < a.embarques || (b.embarques === a.embarques && b.totalS < a.totalS) ? b : a),
    null,
  );
  const menosBaldeacoes =
    minEmbarques && maisRapida && minEmbarques.embarques < maisRapida.embarques ? minEmbarques : null;

  return { maisRapida, menosBaldeacoes, porRodada };
}

/** Straight-line walk time, for UIs that offer "a pé" when origin and destination are close. */
export const tempoAPeS = (a: Coordenada, b: Coordenada) => distanciaM(a, b) / VELOCIDADE_PE_MPS;
