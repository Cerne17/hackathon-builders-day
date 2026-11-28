import type { MotivoDescarte, Posicao, RegistroGps } from "./tipos";

/** Cleaning thresholds. Each one maps to a row of "O que vem errado" in DADOS.md. */
export const LIMITES = {
  /** `datetime` this far from `minuto_utc` is a wrong clock (the bad ones are ~3 h off). */
  relogioErradoMs: 2 * 60 * 60 * 1000,
  /** A reading made after the minute it was received in ended is a wrong clock too. */
  futuroMs: 60 * 1000,
  /** Older than this when received: an old record resent, useless for live state. */
  reenvioMs: 10 * 60 * 1000,
  /** Speed implied by two consecutive positions above this is a GPS jump. */
  saltoKmh: 120,
  /** After this many jumps in a row the vehicle really moved: accept and re-anchor. */
  saltosParaReancorar: 3,
  /** Reported speed above this is nonsense (there are values up to 999). */
  velocidadeMaxima: 100,
  /** Bounding box of the city of Rio de Janeiro, with a small margin. */
  municipio: { latMin: -23.09, latMax: -22.74, lonMin: -43.8, lonMax: -43.09 },
} as const;

const RAIO_TERRA_M = 6_371_000;

/** Great-circle distance in meters. */
export function distanciaM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * RAIO_TERRA_M * Math.asin(Math.sqrt(a));
}

export function dentroDoMunicipio(lat: number, lon: number): boolean {
  const m = LIMITES.municipio;
  return lat >= m.latMin && lat <= m.latMax && lon >= m.lonMin && lon <= m.lonMax;
}

const vazio = (s: string | null | undefined) => (s && s.trim() ? s : null);

export type Limpador = {
  /** Returns the cleaned position, or why the record was dropped. Feed records in file order. */
  processar(reg: RegistroGps, minutoUtc: string): Posicao | MotivoDescarte;
  /** How many records were kept and dropped, by reason. */
  contagem: Record<MotivoDescarte | "aceito", number>;
};

/**
 * Stateful GPS cleaner. It remembers, per vehicle, which `datetime`s it has
 * seen (duplicates) and the last accepted position (impossible jumps).
 */
export function criarLimpador(): Limpador {
  const vistos = new Map<string, Set<number>>();
  const ultima = new Map<string, { lat: number; lon: number; t: number; saltos: number }>();
  const contagem: Limpador["contagem"] = {
    aceito: 0,
    duplicado: 0,
    relogio_errado: 0,
    reenvio_antigo: 0,
    fora_do_municipio: 0,
    salto_impossivel: 0,
  };

  const classificar = (reg: RegistroGps, recebidoEm: number): Posicao | MotivoDescarte => {
    const registradoEm = Date.parse(reg.datetime);
    const atraso = recebidoEm - registradoEm;
    if (!Number.isFinite(registradoEm) || Math.abs(atraso) >= LIMITES.relogioErradoMs) return "relogio_errado";
    if (-atraso > LIMITES.futuroMs) return "relogio_errado";
    if (atraso > LIMITES.reenvioMs) return "reenvio_antigo";

    let doVeiculo = vistos.get(reg.id_veiculo);
    if (!doVeiculo) vistos.set(reg.id_veiculo, (doVeiculo = new Set()));
    if (doVeiculo.has(registradoEm)) return "duplicado";
    doVeiculo.add(registradoEm);

    if (!dentroDoMunicipio(reg.latitude, reg.longitude)) return "fora_do_municipio";

    const ant = ultima.get(reg.id_veiculo);
    // Only check jumps forward in time; a late, older reading never moves the anchor.
    if (ant && registradoEm > ant.t) {
      const horas = (registradoEm - ant.t) / 3_600_000;
      const kmh = distanciaM(ant.lat, ant.lon, reg.latitude, reg.longitude) / 1000 / horas;
      if (kmh > LIMITES.saltoKmh && ++ant.saltos < LIMITES.saltosParaReancorar) return "salto_impossivel";
    }
    if (!ant || registradoEm > ant.t) {
      ultima.set(reg.id_veiculo, { lat: reg.latitude, lon: reg.longitude, t: registradoEm, saltos: 0 });
    }

    const v = reg.velocidade;
    return {
      idVeiculo: reg.id_veiculo,
      servico: vazio(reg.servico),
      sentido: vazio(reg.sentido),
      shapeId: vazio(reg.shape_id),
      lat: reg.latitude,
      lon: reg.longitude,
      velocidade: v == null || v < 0 || v > LIMITES.velocidadeMaxima ? null : v,
      registradoEm,
      recebidoEm,
    };
  };

  return {
    contagem,
    processar(reg, minutoUtc) {
      const r = classificar(reg, Date.parse(minutoUtc));
      contagem[typeof r === "string" ? r : "aceito"]++;
      return r;
    },
  };
}
