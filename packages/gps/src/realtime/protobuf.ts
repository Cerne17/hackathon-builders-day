/**
 * Minimal Protobuf decoder for the GTFS-Realtime VehiclePosition subset the
 * SMTR feeds publish. Pure TypeScript (no `protobufjs`, no codegen), so it runs
 * the same in Node scripts, Vercel functions and the edge.
 *
 * Field numbers follow gtfs-realtime.proto (GTFS-Realtime 2.0). Unknown fields
 * are skipped. proto2 semantics: a field that is not on the wire stays
 * `undefined`, so `direction_id = 0` is distinct from a missing direction.
 */

export class FeedCorrompido extends Error {
  constructor(motivo: string) {
    super(`Feed GTFS-Realtime corrompido: ${motivo}`);
    this.name = "FeedCorrompido";
  }
}

export type CabecalhoBruto = {
  versao?: string;
  /** 0 = FULL_DATASET, 1 = DIFFERENTIAL. Proto default is FULL_DATASET. */
  incrementalidade?: number;
  /** FeedHeader.timestamp, POSIX seconds. */
  timestamp?: number;
};

export type ViagemBruta = {
  tripId?: string;
  routeId?: string;
  directionId?: number;
  startTime?: string;
  startDate?: string;
  scheduleRelationship?: number;
};

export type VeiculoBruto = {
  viagem?: ViagemBruta;
  posicao?: { latitude?: number; longitude?: number; bearing?: number; speed?: number };
  /** VehiclePosition.timestamp, POSIX seconds. */
  timestamp?: number;
  veiculo?: { id?: string; label?: string };
};

export type EntidadeBruta = { id?: string; removida?: boolean; veiculo?: VeiculoBruto };
export type FeedBruto = { cabecalho?: CabecalhoBruto; entidades: EntidadeBruta[] };

const VARINT = 0;
const FIXO64 = 1;
const DELIMITADO = 2;
const FIXO32 = 5;

type Campo = { numero: number; tipo: number; inicio: number; fim: number; valor: number };

const utf8 = new TextDecoder("utf-8", { fatal: false });

/** Reads every field of one message. `valor` holds the varint/fixed value; slices use inicio/fim. */
function* campos(buf: Uint8Array, inicio = 0, fim = buf.length): Generator<Campo> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let p = inicio;

  const varint = (): number => {
    // Multiplication instead of bit shifts: values past 2^31 (timestamps) stay exact up to 2^53.
    let resultado = 0;
    let escala = 1;
    for (let i = 0; i < 10; i++) {
      if (p >= fim) throw new FeedCorrompido("varint truncado");
      const b = buf[p++];
      resultado += (b & 0x7f) * escala;
      if (b < 0x80) return resultado;
      escala *= 128;
    }
    throw new FeedCorrompido("varint longo demais");
  };

  while (p < fim) {
    const chave = varint();
    const numero = Math.floor(chave / 8);
    const tipo = chave % 8;
    if (numero === 0) throw new FeedCorrompido("campo número 0");
    switch (tipo) {
      case VARINT:
        yield { numero, tipo, inicio: p, fim: p, valor: varint() };
        break;
      case FIXO64:
        if (p + 8 > fim) throw new FeedCorrompido("fixed64 truncado");
        yield { numero, tipo, inicio: p, fim: p + 8, valor: view.getFloat64(p, true) };
        p += 8;
        break;
      case DELIMITADO: {
        const n = varint();
        if (p + n > fim) throw new FeedCorrompido("bloco delimitado além do fim");
        yield { numero, tipo, inicio: p, fim: p + n, valor: n };
        p += n;
        break;
      }
      case FIXO32:
        if (p + 4 > fim) throw new FeedCorrompido("fixed32 truncado");
        yield { numero, tipo, inicio: p, fim: p + 4, valor: view.getFloat32(p, true) };
        p += 4;
        break;
      default:
        throw new FeedCorrompido(`tipo de fio ${tipo} não suportado`);
    }
  }
}

const texto = (buf: Uint8Array, c: Campo) => utf8.decode(buf.subarray(c.inicio, c.fim));
const ehTexto = (c: Campo) => c.tipo === DELIMITADO;
const ehVarint = (c: Campo) => c.tipo === VARINT;
const ehFloat = (c: Campo) => c.tipo === FIXO32;

function cabecalho(buf: Uint8Array, i: number, f: number): CabecalhoBruto {
  const h: CabecalhoBruto = {};
  for (const c of campos(buf, i, f)) {
    if (c.numero === 1 && ehTexto(c)) h.versao = texto(buf, c);
    else if (c.numero === 2 && ehVarint(c)) h.incrementalidade = c.valor;
    else if (c.numero === 3 && ehVarint(c)) h.timestamp = c.valor;
  }
  return h;
}

function viagem(buf: Uint8Array, i: number, f: number): ViagemBruta {
  const v: ViagemBruta = {};
  for (const c of campos(buf, i, f)) {
    if (c.numero === 1 && ehTexto(c)) v.tripId = texto(buf, c);
    else if (c.numero === 2 && ehTexto(c)) v.startTime = texto(buf, c);
    else if (c.numero === 3 && ehTexto(c)) v.startDate = texto(buf, c);
    else if (c.numero === 4 && ehVarint(c)) v.scheduleRelationship = c.valor;
    else if (c.numero === 5 && ehTexto(c)) v.routeId = texto(buf, c);
    else if (c.numero === 6 && ehVarint(c)) v.directionId = c.valor;
  }
  return v;
}

function posicao(buf: Uint8Array, i: number, f: number): NonNullable<VeiculoBruto["posicao"]> {
  const p: NonNullable<VeiculoBruto["posicao"]> = {};
  for (const c of campos(buf, i, f)) {
    if (!ehFloat(c)) continue;
    if (c.numero === 1) p.latitude = c.valor;
    else if (c.numero === 2) p.longitude = c.valor;
    else if (c.numero === 3) p.bearing = c.valor;
    else if (c.numero === 5) p.speed = c.valor;
  }
  return p;
}

function descritor(buf: Uint8Array, i: number, f: number): NonNullable<VeiculoBruto["veiculo"]> {
  const d: NonNullable<VeiculoBruto["veiculo"]> = {};
  for (const c of campos(buf, i, f)) {
    if (c.numero === 1 && ehTexto(c)) d.id = texto(buf, c);
    else if (c.numero === 2 && ehTexto(c)) d.label = texto(buf, c);
  }
  return d;
}

function veiculo(buf: Uint8Array, i: number, f: number): VeiculoBruto {
  const v: VeiculoBruto = {};
  for (const c of campos(buf, i, f)) {
    if (c.numero === 1 && ehTexto(c)) v.viagem = viagem(buf, c.inicio, c.fim);
    else if (c.numero === 2 && ehTexto(c)) v.posicao = posicao(buf, c.inicio, c.fim);
    else if (c.numero === 5 && ehVarint(c)) v.timestamp = c.valor;
    else if (c.numero === 8 && ehTexto(c)) v.veiculo = descritor(buf, c.inicio, c.fim);
  }
  return v;
}

function entidade(buf: Uint8Array, i: number, f: number): EntidadeBruta {
  const e: EntidadeBruta = {};
  for (const c of campos(buf, i, f)) {
    if (c.numero === 1 && ehTexto(c)) e.id = texto(buf, c);
    else if (c.numero === 2 && ehVarint(c)) e.removida = c.valor !== 0;
    else if (c.numero === 4 && ehTexto(c)) e.veiculo = veiculo(buf, c.inicio, c.fim);
  }
  return e;
}

/** Decodes a FeedMessage. Throws `FeedCorrompido` on malformed bytes. */
export function decodificarFeed(bytes: Uint8Array): FeedBruto {
  const feed: FeedBruto = { entidades: [] };
  for (const c of campos(bytes)) {
    if (c.numero === 1 && ehTexto(c)) feed.cabecalho = cabecalho(bytes, c.inicio, c.fim);
    else if (c.numero === 2 && ehTexto(c)) feed.entidades.push(entidade(bytes, c.inicio, c.fim));
  }
  return feed;
}
