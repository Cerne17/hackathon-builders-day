/**
 * Contract between the passenger screens and the engines (issue #19).
 * Query schemas validate what the routes receive; response schemas are the
 * shape the screens read. Times are ISO 8601 strings in UTC.
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Query params
// ---------------------------------------------------------------------------

const numero = z.coerce.number().refine(Number.isFinite, "número inválido");
/** Optional instant; default is the shared simulated clock. */
const instante = z.iso.datetime({ offset: true }).optional();

export const consultaPontos = z.object({
  lat: numero.min(-90).max(90),
  lon: numero.min(-180).max(180),
  raio: numero.min(50).max(2000).default(500),
});

export const consultaChegadas = z.object({ t: instante });
/** Stop screens show boardable buses; an onboard passenger may query a terminus. */
export const consultaChegadasPonto = consultaChegadas.extend({
  uso: z.enum(["embarque", "desembarque"]).default("embarque"),
});

/** Destination search by stop name (issue #21). */
export const consultaBusca = z.object({ q: z.string().trim().min(2).max(80) });

/** "lat,lon" or a GTFS stop_id. */
export const lugar = z.string().min(1).transform((s, ctx) => {
  const m = s.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (m) return { tipo: "coordenada" as const, lat: Number(m[1]), lon: Number(m[2]) };
  if (/^[\w.-]+$/.test(s)) return { tipo: "ponto" as const, stopId: s };
  ctx.addIssue({ code: "custom", message: "use 'lat,lon' ou um stop_id" });
  return z.NEVER;
});

export const consultaRotas = z.object({
  de: lugar,
  para: lugar,
  t: instante,
  k: z.coerce.number().int().min(1).max(5).optional(),
});

/** Comma-separated list, so the favorites screen asks for every stop/line at once. */
const lista = z
  .string()
  .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean))
  .pipe(z.array(z.string().regex(/^[\w.-]+$/)).min(1).max(50));

export const consultaAlertas = z
  .object({ ponto: lista.optional(), linha: lista.optional(), t: instante })
  .refine((q) => q.ponto || q.linha, "informe ponto ou linha");

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

export const ponto = z.object({
  stopId: z.string(),
  nome: z.string(),
  lat: z.number(),
  lon: z.number(),
  distanciaM: z.number().optional(),
});
export type PontoApi = z.infer<typeof ponto>;

export const linhaDoPonto = z.object({
  shapeId: z.string(),
  linha: z.string(),
  nome: z.string().nullable(),
  destino: z.string().nullable(),
  cor: z.string().nullable(),
});
export type LinhaDoPontoApi = z.infer<typeof linhaDoPonto>;

export const respostaPontos = z.object({ pontos: z.array(ponto) });

/** Stops matching a name; stops sharing a name (one per side of the street) collapse into one. */
export const respostaBusca = z.object({ resultados: z.array(ponto.extend({ linhas: z.array(z.string()) })) });
export type ResultadoBuscaApi = z.infer<typeof respostaBusca>["resultados"][number];

/** One bus coming to the stop. `chegada` null = GPS silent, only the last position is known. */
export const chegada = z.object({
  idVeiculo: z.string(),
  shapeId: z.string(),
  linha: z.string(),
  destino: z.string().nullable(),
  chegada: z.string().nullable(),
  min: z.string().nullable(),
  max: z.string().nullable(),
  minutos: z.number().nullable(),
  paradasRestantes: z.number().nullable(),
  /** Seconds since the vehicle's last GPS record, at the query instant. */
  idadeGpsS: z.number(),
  gpsMudo: z.boolean(),
});
export type ChegadaApi = z.infer<typeof chegada>;

export const respostaChegadas = z.object({
  fonte: z.enum(["demonstracao", "ao_vivo"]).optional(),
  instante: z.string(),
  ponto,
  linhas: z.array(linhaDoPonto.extend({ intervaloMin: z.number().nullable() })),
  chegadas: z.array(chegada),
});
export type RespostaChegadas = z.infer<typeof respostaChegadas>;

export const veiculo = z.object({
  modal: z.enum(["onibus", "brt"]).optional(),
  registradoEm: z.string().optional(),
  idVeiculo: z.string(),
  lat: z.number(),
  lon: z.number(),
  idadeS: z.number(),
  gpsMudo: z.boolean(),
});

export const respostaLinha = z.object({
  fonte: z.enum(["demonstracao", "ao_vivo"]).optional(),
  instante: z.string(),
  shapeId: z.string(),
  linha: z.string(),
  nome: z.string().nullable(),
  destino: z.string().nullable(),
  cor: z.string().nullable(),
  /** [lon, lat] polyline, simplified for drawing. */
  tracado: z.array(z.tuple([z.number(), z.number()])),
  /** `proximoMin`: minutes until the next bus with a recent GPS reaches the stop; null = none coming. */
  pontos: z.array(ponto.extend({ seq: z.number(), proximoMin: z.number().nullable() })),
  veiculos: z.array(veiculo),
  intervaloMin: z.number().nullable(),
});
export type RespostaLinha = z.infer<typeof respostaLinha>;

const coordenadaNomeada = z.object({ stopId: z.string().nullable(), nome: z.string(), lat: z.number(), lon: z.number() });

export const perna = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("pe"), de: coordenadaNomeada, para: coordenadaNomeada, distM: z.number(), duracaoS: z.number() }),
  z.object({
    tipo: z.literal("onibus"),
    shapeId: z.string(),
    linha: z.string(),
    destino: z.string().nullable(),
    esperaS: z.number(),
    fonteEspera: z.enum(["eta", "intervalo"]),
    viagemS: z.number(),
    paradas: z.array(coordenadaNomeada.extend({ stopId: z.string() })),
  }),
]);

/** Fare from the GTFS (issue #64): per bus leg, Bilhete Único integration applied. */
export const precoRota = z.object({
  reais: z.number(),
  pernas: z.array(z.object({ linha: z.string(), fareId: z.string(), reais: z.number(), integrada: z.boolean() })),
  /** Every leg on an integrated fare: the "segunda passagem grátis" note applies. */
  soBilheteUnico: z.boolean(),
});

export const rota = z.object({
  totalS: z.number(),
  embarques: z.number(),
  baldeacoes: z.number(),
  aPeM: z.number(),
  pernas: z.array(perna),
  preco: precoRota.optional(),
});
export type RotaApi = z.infer<typeof rota>;

export const alerta = z.object({
  id: z.string(),
  tipo: z.string(),
  servico: z.string(),
  stopId: z.string().nullable(),
  texto: z.string(),
  publicadoEm: z.string(),
});
export type AlertaApi = z.infer<typeof alerta>;

export const respostaRotas = z.object({
  instante: z.string(),
  maisRapida: rota.nullable(),
  menosBaldeacoes: rota.nullable(),
  /** Alerts on the lines and stops of the returned routes (issue #26). */
  alertas: z.array(alerta),
});
export type RespostaRotas = z.infer<typeof respostaRotas>;

export const respostaAlertas = z.object({ alertas: z.array(alerta) });

export const erroApi = z.object({ erro: z.string(), detalhes: z.unknown().optional() });

/** A vehicle silent for longer than this shows "última posição há X min" (same as the line monitor). */
export const GPS_MUDO_S = 300;

// ---------------------------------------------------------------------------
// Passenger reports (safety and service problems)
// ---------------------------------------------------------------------------

export const TIPOS_RELATO = [
  "tiroteio",
  "fogo",
  "acidente",
  "quebrou",
  "desvio",
  "assedio",
  "atraso",
  "nao_passou",
  "lotado",
  "nao_parou",
  "outro",
] as const;
export type TipoRelato = (typeof TIPOS_RELATO)[number];

/** POST /api/relatos body. Located by line / stop / vehicle, never by person. */
export const corpoRelato = z.object({
  tipo: z.enum(TIPOS_RELATO),
  servico: z.string().max(20).optional(),
  shapeId: z.string().max(40).optional(),
  stopId: z.string().max(40).optional(),
  idVeiculo: z.string().max(40).optional(),
  lat: z.number().min(-23.2).max(-22.6).optional(),
  lon: z.number().min(-43.9).max(-43.0).optional(),
  texto: z.string().trim().max(280).optional(),
});
export type CorpoRelato = z.infer<typeof corpoRelato>;

export const respostaRelato = z.object({
  id: z.string(),
  instante: z.string(),
  /** Other reports of the same kind on the same line or stop in the last 15 simulated minutes. */
  parecidos: z.number(),
});
export type RespostaRelato = z.infer<typeof respostaRelato>;
