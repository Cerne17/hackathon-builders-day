/**
 * Every detector threshold in one place. Times in seconds unless the name
 * says otherwise, distances in meters.
 */
export const LIMIARES = {
  /** Stop passages: same rules as the official observed arrivals (CHEGADAS.md). */
  passagem: {
    /** A reading farther than this from its shape is ignored and breaks the sequence. */
    afastamentoMaxM: 60,
    /** Two consecutive readings at most this far apart in time... */
    intervaloMaxS: 90,
    /** ...and at most this far apart along the shape produce passages. */
    avancoMaxM: 1500,
    /** Moving back more than this along the shape starts a new lap. */
    recuoNovaVoltaM: 400,
  },

  buraco: {
    /** The gap must be at least this many times the reference headway... */
    razaoMin: 2.5,
    /** ...and exceed it by at least this much. */
    excessoMinS: 10 * 60,
    /**
     * Cross-check: any other vehicle of the line seen this close to the stop
     * during the gap means a passage was missed (shape switch at a terminal,
     * reading gap), so there is no gap.
     */
    raioAvistamentoM: 80,
    /**
     * Second cross-check: passages computed with looser rules (bus on a
     * parallel lane, sparse readings) also prove the stop was served.
     */
    passagemSolta: { afastamentoMaxM: 200, intervaloMaxS: 180, avancoMaxM: 3000 },
    /** Stops this close to either end of the shape are terminals (buses wait there). */
    margemTerminalPontos: 2,
  },

  comboio: {
    /** Two different vehicles passing the same stop within this... */
    intervaloMaxS: 90,
    /** ...while the reference headway is at least this... */
    referenciaMinS: 8 * 60,
    /** ...and at least this many times the observed gap. */
    razaoMin: 3,
    /** Confirm at this many distinct stops before raising the event. */
    confirmacoes: 3,
    /** Stops listed in the evidence (the rest are counted). */
    pontosNaEvidencia: 4,
    margemTerminalPontos: 2,
  },

  desvio: {
    /** Reading farther than this from its own shape counts as off route. */
    afastamentoMinM: 300,
    /** Off route for at least this many consecutive readings... */
    leiturasMin: 4,
    /** ...spanning at least this long. */
    duracaoMinS: 3 * 60,
    /** The vehicle must have moved at least this much while off route (rules out parked buses). */
    deslocamentoMinM: 300,
    /** Closer than this to another shape of the same line: wrong shape label, not a detour. */
    outroTracadoM: 100,
    /**
     * Only a vehicle seen on its shape earlier in the window can leave it.
     * Without this, buses driving from the garage to the terminal with the
     * next trip's shape already set look like detours.
     */
    exigirPassagemPeloTracado: true,
  },

  gpsMudo: {
    /** Silent for longer than this... */
    silencioMinS: 5 * 60,
    /** ...but not longer than this (by then it left the map, see IDADE_MAXIMA_MS). */
    silencioMaxS: 30 * 60,
    /** Last reading at most this far from its shape (in service, not in a garage). */
    afastamentoMaxM: 100,
    /** Last reading at least this far from both ends of the shape (not resting at a terminal). */
    distanciaTerminalM: 800,
    /** The vehicle moved at least this much in the readings before going silent. */
    deslocamentoMinM: 150,
  },

  viagemNaoSaiu: {
    /** Only evaluated at these minutes after the first instant (fleet needs time to show up). */
    minutosDeAvaliacao: [30, 60],
    /** A vehicle counts as active on its line if its last reading is at most this old. */
    idadeMaxS: 10 * 60,
    /** Raised when active vehicles are at most this fraction of the planned fleet... */
    fracaoMax: 0.5,
    /** ...and at least this many vehicles are missing. */
    faltandoMin: 3,
    /** Lines with no vehicle at all are skipped: the operator may simply not report GPS. */
    exigirAoMenosUm: true,
  },

  /**
   * The same tipo + servico + stop/vehicle within this window is one event.
   * The same detection key (vehicle pair, silence episode, line) is one event, ever.
   */
  janelaDeduplicacaoS: 30 * 60,
  /** Rio is UTC-3 all year (no DST since 2019). */
  fusoS: -3 * 3600,
} as const;

type Ampliar<T> = T extends number
  ? number
  : T extends boolean
    ? boolean
    : T extends readonly (infer U)[]
      ? readonly Ampliar<U>[]
      : { readonly [K in keyof T]: Ampliar<T[K]> };

/** Same shape as LIMIARES, with plain number/boolean types so tests can tweak values. */
export type Limiares = Ampliar<typeof LIMIARES>;
