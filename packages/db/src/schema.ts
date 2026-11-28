/**
 * Database schema (source of truth). Change it here, then run
 * `pnpm --filter @repo/db db:generate` and commit the generated migration.
 *
 * Column names in `eventos`, `triagens` and `decisoes` follow the delivery
 * templates in docs/evento/mobilidade/modelos/, so a table exports straight
 * to the CSV the judges expect.
 */
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const tipoEvento = pgEnum("tipo_evento", [
  "atraso",
  "viagem_nao_saiu",
  "desvio",
  "comboio",
  "buraco",
  "gps_mudo",
]);

export const recomendacao = pgEnum("recomendacao", ["avisar", "nao_avisar"]);

export const decisaoHumana = pgEnum("decisao_humana", ["aceitou", "rejeitou", "ajustou"]);

/**
 * Data source a row belongs to (ADR 0010, mirrors `FONTES` in @repo/shared).
 * Events, incidents and reports carry it; triages, decisions and alerts follow
 * their event, so a demo approval never becomes a live alert.
 */
export const fonteDados = pgEnum("fonte_dados", ["demonstracao", "ao_vivo"]);
export type FonteDados = (typeof fonteDados.enumValues)[number];
const fonte = () => fonteDados("fonte").notNull().default("demonstracao");

export const statusRun = pgEnum("status_run", [
  "running",
  "waiting_human",
  "succeeded",
  "failed",
]);

/** Level 2: candidate events found by the detector, each with evidence. */
export const eventos = pgTable(
  "eventos",
  {
    idEvento: text("id_evento").primaryKey(),
    detectadoEm: instant("detectado_em").notNull(),
    tipo: tipoEvento("tipo").notNull(),
    servico: text("servico").notNull(),
    idVeiculo: text("id_veiculo"),
    stopId: text("stop_id"),
    descricao: text("descricao").notNull(),
    evidencia: text("evidencia").notNull(),
    confianca: real("confianca").notNull(),
    modeloDetector: text("modelo_detector").notNull(),
    /** Set by the incident coordinator when it groups this event (not exported). */
    idIncidente: uuid("id_incidente").references(() => incidentes.id),
    fonte: fonte(),
    modalSmtr: text("modal_smtr", { enum: ["onibus", "brt"] }),
    gtfsVersao: text("gtfs_versao"),
    routeIdSmtr: text("route_id_smtr"),
    avisoRetiradoEm: instant("aviso_retirado_em"),
    avisoRetiradoPor: text("aviso_retirado_por"),
  },
  (t) => [index("eventos_servico_idx").on(t.servico, t.detectadoEm), index("eventos_fonte_idx").on(t.fonte, t.detectadoEm)],
);

export const smtrDetectorCursores = pgTable("smtr_detector_cursores", {
  modal: text("modal", { enum: ["onibus", "brt"] }).notNull(),
  gtfsVersao: text("gtfs_versao").notNull(),
  processadoAte: instant("processado_ate").notNull(),
}, (t) => [primaryKey({ columns: [t.modal, t.gtfsVersao] })]);

/** Level 3: the triage agent's assessment of an event (a different model than the detector). */
export const triagens = pgTable("triagens", {
  id: uuid("id").primaryKey().defaultRandom(),
  idEvento: text("id_evento")
    .notNull()
    .references(() => eventos.idEvento),
  avaliadoEm: instant("avaliado_em").notNull().defaultNow(),
  modeloTriagem: text("modelo_triagem").notNull(),
  confiancaTriagem: real("confianca_triagem").notNull(),
  recomendacao: recomendacao("recomendacao").notNull(),
  textoSugerido: text("texto_sugerido"),
  justificativa: text("justificativa").notNull(),
  runId: uuid("run_id").references(() => agentRuns.id),
  /** The Line Monitor run whose parecer this triage read (model A, #57). */
  monitorRunId: uuid("monitor_run_id").references(() => agentRuns.id),
});

/** Level 3: the human operator's decision on a triage, kept as the audit record. */
export const decisoes = pgTable("decisoes", {
  id: uuid("id").primaryKey().defaultRandom(),
  triagemId: uuid("triagem_id")
    .notNull()
    .references(() => triagens.id),
  decisaoHumana: decisaoHumana("decisao_humana").notNull(),
  operador: text("operador").notNull(),
  decididoEm: instant("decidido_em").notNull().defaultNow(),
  textoFinal: text("texto_final"),
}, (t) => [
  // One human decision per triage: a double click cannot record two.
  uniqueIndex("decisoes_triagem_idx").on(t.triagemId),
]);

/** One agent execution: what it was asked, which model ran, how it ended. */
export const agentRuns = pgTable("agent_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  agent: text("agent").notNull(),
  model: text("model").notNull(),
  input: jsonb("input").notNull(),
  output: jsonb("output"),
  status: statusRun("status").notNull().default("running"),
  error: text("error"),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  startedAt: instant("started_at").notNull().defaultNow(),
  finishedAt: instant("finished_at"),
});

/** Each step of a run (model call or tool call), so every decision is traceable. */
export const agentSteps = pgTable(
  "agent_steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    stepIndex: integer("step_index").notNull(),
    kind: text("kind", { enum: ["text", "tool_call", "tool_result", "human"] }).notNull(),
    toolName: text("tool_name"),
    payload: jsonb("payload").notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [index("agent_steps_run_idx").on(t.runId, t.stepIndex)],
);

// ---------------------------------------------------------------------------
// GTFS (planned network), loaded by `pnpm gtfs:load` from the event's
// gtfs_schedule.zip. One representative trip per shape: trips that share a
// shape share the stop sequence, so this keeps ~54k rows instead of ~1M.
// ---------------------------------------------------------------------------

export const tipoDia = pgEnum("tipo_dia", ["util", "sabado", "domingo"]);

export const gtfsStops = pgTable(
  "gtfs_stops",
  {
    stopId: text("stop_id").primaryKey(),
    stopCode: text("stop_code"),
    stopName: text("stop_name").notNull(),
    lat: doublePrecision("lat").notNull(),
    lon: doublePrecision("lon").notNull(),
    /** 0 = stop or platform, 1 = station (parent of platforms). */
    locationType: integer("location_type").notNull().default(0),
    parentStation: text("parent_station"),
  },
  (t) => [index("gtfs_stops_lat_lon_idx").on(t.lat, t.lon)],
);

export const gtfsRoutes = pgTable("gtfs_routes", {
  routeId: text("route_id").primaryKey(),
  agencyId: text("agency_id"),
  /** The line number passengers see, e.g. "371" or "SP759". Always text. */
  shortName: text("short_name").notNull(),
  longName: text("long_name"),
  routeType: integer("route_type").notNull(),
  color: text("color"),
  textColor: text("text_color"),
});

export const gtfsShapes = pgTable(
  "gtfs_shapes",
  {
    shapeId: text("shape_id").primaryKey(),
    routeId: text("route_id")
      .notNull()
      .references(() => gtfsRoutes.routeId),
    directionId: integer("direction_id"),
    headsign: text("headsign"),
    /** Trip whose stop_times gave the stop sequence and offsets. */
    tripId: text("trip_id").notNull(),
    comprimentoM: real("comprimento_m").notNull(),
    /** Full-resolution polyline: [lon, lat, distance along shape in m]. */
    pontos: jsonb("pontos").$type<[number, number, number][]>().notNull(),
  },
  (t) => [index("gtfs_shapes_route_idx").on(t.routeId)],
);

export const gtfsShapeStops = pgTable(
  "gtfs_shape_stops",
  {
    shapeId: text("shape_id")
      .notNull()
      .references(() => gtfsShapes.shapeId, { onDelete: "cascade" }),
    /** 0-based position in the shape's stop sequence. */
    seq: integer("seq").notNull(),
    stopId: text("stop_id")
      .notNull()
      .references(() => gtfsStops.stopId),
    /** Distance along the shape, in meters (GTFS shape_dist_traveled). */
    distM: real("dist_m").notNull(),
    /** Planned seconds from the first stop (stop_times are relative for frequency trips). */
    offsetS: integer("offset_s").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.shapeId, t.seq] }),
    index("gtfs_shape_stops_stop_idx").on(t.stopId),
  ],
);

export const gtfsHeadways = pgTable(
  "gtfs_headways",
  {
    shapeId: text("shape_id")
      .notNull()
      .references(() => gtfsShapes.shapeId, { onDelete: "cascade" }),
    dia: tipoDia("dia").notNull(),
    /** Seconds since midnight; may exceed 86400 (GTFS allows 29:00:00). */
    inicioS: integer("inicio_s").notNull(),
    fimS: integer("fim_s").notNull(),
    headwayS: integer("headway_s").notNull(),
  },
  (t) => [primaryKey({ columns: [t.shapeId, t.dia, t.inicioS] })],
);

// ---------------------------------------------------------------------------
// Typical travel times, built by `pnpm trechos:build` from the observed
// arrivals of the history Saturdays (ADR 0004). Used by ETA (#13), routing
// (#15) and the slowdown layer.
// ---------------------------------------------------------------------------

/** `faixa_min` value meaning "all time slots together" (fallback row). */
export const FAIXA_TODAS = -1;

/**
 * Arrival-to-arrival time between consecutive stops seq_de → seq_de + 1 of a
 * shape (includes dwell at seq_de), per 15-minute slot of local time.
 */
export const trechoTempos = pgTable(
  "trecho_tempos",
  {
    shapeId: text("shape_id")
      .notNull()
      .references(() => gtfsShapes.shapeId, { onDelete: "cascade" }),
    seqDe: integer("seq_de").notNull(),
    /** Slot start in minutes since local midnight (600 = 10:00), or -1 for all slots. */
    faixaMin: integer("faixa_min").notNull(),
    medianaS: real("mediana_s").notNull(),
    p10S: real("p10_s").notNull(),
    p90S: real("p90_s").notNull(),
    n: integer("n").notNull(),
  },
  (t) => [primaryKey({ columns: [t.shapeId, t.seqDe, t.faixaMin] })],
);

/** Median speed of a whole shape per slot: fallback for segments without data. */
export const tracadoVelocidades = pgTable(
  "tracado_velocidades",
  {
    shapeId: text("shape_id")
      .notNull()
      .references(() => gtfsShapes.shapeId, { onDelete: "cascade" }),
    faixaMin: integer("faixa_min").notNull(),
    medianaMps: real("mediana_mps").notNull(),
    n: integer("n").notNull(),
  },
  (t) => [primaryKey({ columns: [t.shapeId, t.faixaMin] })],
);
export const statusIncidente = pgEnum("status_incidente", ["aberto", "triado", "decidido", "descartado"]);

/**
 * Incident = events of one or more lines on the same stretch within a 10 min
 * window, grouped by deterministic code (ADR 0006, row 11) and ranked by impact.
 */
export const incidentes = pgTable(
  "incidentes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Grouping key: stop_id, or shape_id when the event has no stop. */
    trecho: text("trecho").notNull(),
    janelaInicio: instant("janela_inicio").notNull(),
    janelaFim: instant("janela_fim").notNull(),
    tipoPrincipal: tipoEvento("tipo_principal").notNull(),
    servicos: text("servicos").array().notNull(),
    prioridade: real("prioridade").notNull(),
    status: statusIncidente("status").notNull().default("aberto"),
    criadoEm: instant("criado_em").notNull().defaultNow(),
    fonte: fonte(),
  },
  (t) => [index("incidentes_fila_idx").on(t.fonte, t.status, t.prioridade)],
);

/**
 * Replay of the main case (Saturday A): each vehicle's last valid position as
 * known at each minute, after cleaning. Built offline by
 * `pnpm --filter @repo/gps replay:carregar` (issue #11).
 */
export const posicoesReplay = pgTable(
  "posicoes_replay",
  {
    instante: instant("instante").notNull(),
    idVeiculo: text("id_veiculo").notNull(),
    servico: text("servico"),
    sentido: text("sentido"),
    shapeId: text("shape_id"),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    velocidade: real("velocidade"),
    registradoEm: instant("registrado_em").notNull(),
    idadeS: integer("idade_s").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.instante, t.idVeiculo] }),
    index("posicoes_replay_servico_idx").on(t.servico, t.instante),
  ],
);

/**
 * Single-row operation context shared by every screen: the selected data source
 * and the demo's simulated clock (packages/gps/src/relogio.ts, ADR 0010).
 */
export const relogioSimulado = pgTable("relogio_simulado", {
  revisao: integer("revisao").notNull().default(1),
  id: integer("id").primaryKey().default(1),
  fonte: fonte(),
  instanteBase: instant("instante_base").notNull(),
  ancoraReal: instant("ancora_real").notNull(),
  velocidade: real("velocidade").notNull().default(1),
  pausado: boolean("pausado").notNull().default(true),
});

export const papelUsuario = pgEnum("papel_usuario", ["passageiro", "operador"]);

export const authUser = pgTable("auth_user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  papel: papelUsuario("papel").notNull().default("passageiro"),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});

export const authSession = pgTable(
  "auth_session",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    expiresAt: instant("expires_at").notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id").notNull().references(() => authUser.id, { onDelete: "cascade" }),
  },
  (t) => [index("auth_session_user_idx").on(t.userId)],
);

export const authAccount = pgTable(
  "auth_account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull().references(() => authUser.id, { onDelete: "cascade" }),
    password: text("password"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: instant("access_token_expires_at"),
    refreshTokenExpiresAt: instant("refresh_token_expires_at"),
    scope: text("scope"),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [index("auth_account_user_idx").on(t.userId)],
);

export const authVerification = pgTable(
  "auth_verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: instant("expires_at").notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [index("auth_verification_identifier_idx").on(t.identifier)],
);

// ---------------------------------------------------------------------------
// Passenger account data (#22, ADR 0008): only for signed-in users. Anonymous
// passengers use every screen without these tables.
// ---------------------------------------------------------------------------

export const tipoFavorito = pgEnum("tipo_favorito", ["ponto", "linha"]);

/** A stop (GTFS stop_id) or a line (number passengers see, e.g. "371") the user follows. */
export const favoritos = pgTable(
  "favoritos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    usuarioId: text("usuario_id").notNull().references(() => authUser.id, { onDelete: "cascade" }),
    tipo: tipoFavorito("tipo").notNull(),
    /** stop_id for `ponto`, line number for `linha`. */
    ref: text("ref").notNull(),
    /** Name shown in the list (stop name, "371 · Leblon"), saved so the list needs no GTFS lookup. */
    rotulo: text("rotulo").notNull(),
    criadoEm: instant("criado_em").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("favoritos_usuario_ref_idx").on(t.usuarioId, t.tipo, t.ref)],
);

/** Each route the user looked up, newest first. `de` / `para` are "lat,lon" or a stop_id, as in /api/rotas. */
export const trajetosHistorico = pgTable(
  "trajetos_historico",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    usuarioId: text("usuario_id").notNull().references(() => authUser.id, { onDelete: "cascade" }),
    de: text("de").notNull(),
    para: text("para").notNull(),
    consultadoEm: instant("consultado_em").notNull().defaultNow(),
  },
  (t) => [index("trajetos_historico_usuario_idx").on(t.usuarioId, t.consultadoEm)],
);

/**
 * Events the rule detector finds on each of the five available Saturdays (3
 * history days + Saturday A and B), loaded offline by
 * `pnpm --filter @repo/detector recorrencia` for the recurrence report (#61,
 * ADR 0006 row 9). Separate from `eventos`, which is the live replay queue.
 */
export const recorrenciaEventos = pgTable(
  "recorrencia_eventos",
  {
    /** Local date of the Saturday, YYYY-MM-DD. */
    dia: text("dia").notNull(),
    idEvento: text("id_evento").notNull(),
    detectadoEm: instant("detectado_em").notNull(),
    tipo: tipoEvento("tipo").notNull(),
    servico: text("servico").notNull(),
    stopId: text("stop_id"),
    confianca: real("confianca").notNull(),
  },
  (t) => [primaryKey({ columns: [t.dia, t.idEvento] }), index("recorrencia_servico_idx").on(t.servico, t.tipo)],
);

/** What a passenger reports from the app (issue: safety and service reports). */
export const tipoRelato = pgEnum("tipo_relato", [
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
]);

/**
 * Passenger reports. A report is a candidate, never a fact: the operator
 * decides what reaches other passengers (ADR 0003). Located by stop / line /
 * vehicle and coordinates, never by a person: no user id is stored.
 */
export const relatos = pgTable(
  "relatos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    criadoEm: instant("criado_em").notNull().defaultNow(),
    /** Simulated replay instant the report refers to (ADR 0004). */
    instante: instant("instante").notNull(),
    tipo: tipoRelato("tipo").notNull(),
    servico: text("servico"),
    shapeId: text("shape_id"),
    stopId: text("stop_id"),
    idVeiculo: text("id_veiculo"),
    lat: doublePrecision("lat"),
    lon: doublePrecision("lon"),
    texto: text("texto"),
    fonte: fonte(),
  },
  (t) => [index("relatos_servico_idx").on(t.servico, t.instante), index("relatos_tipo_idx").on(t.tipo, t.instante)],
);

/** Persistent SMTR collection, versioned independently of replay (#130). */
export const smtrCatalogos = pgTable("smtr_catalogos", {
  versao: text("versao").primaryKey(),
  viagens: jsonb("viagens").$type<{ tripId: string; shapeId: string; routeId: string; directionId: number | null }[]>().notNull(),
  formasHash: text("formas_hash").notNull(),
  carregadoEm: instant("carregado_em").notNull().defaultNow(),
});
export const smtrFeeds = pgTable("smtr_feeds", {
  modal: text("modal", { enum: ["onibus", "brt"] }).primaryKey(),
  token: uuid("token"),
  leaseAte: instant("lease_ate"),
  proximaTentativa: instant("proxima_tentativa").notNull().defaultNow(),
  estado: jsonb("estado").$type<Record<string, unknown>>().notNull().default({}),
});
export const posicoesAoVivo = pgTable("posicoes_ao_vivo", {
  routeId: text("route_id"), tripId: text("trip_id"), rumo: real("rumo"),
  shapeCandidatoId: text("shape_candidato_id"),
  instante: instant("instante").notNull(),
  idVeiculo: text("id_veiculo").notNull(),
  servico: text("servico"), sentido: text("sentido"), shapeId: text("shape_id"),
  latitude: doublePrecision("latitude").notNull(), longitude: doublePrecision("longitude").notNull(),
  velocidade: real("velocidade"), registradoEm: instant("registrado_em").notNull(),
  publicadoEm: instant("publicado_em").notNull(), versaoGtfs: text("versao_gtfs").notNull(),
  modal: text("modal", { enum: ["onibus", "brt"] }).notNull(),
  vinculo: text("vinculo").notNull(),
}, t => [
  primaryKey({ columns: [t.idVeiculo, t.registradoEm, t.versaoGtfs] }),
  index("posicoes_vivo_instante_idx").on(t.instante),
  index("posicoes_vivo_linha_idx").on(t.servico, t.instante),
  index("posicoes_vivo_shape_idx").on(t.shapeId, t.instante),
]);

/**
 * Short-lived state of a Telegram trip conversation (one row per private chat),
 * so a follow-up message completes the request whether or not the person used
 * "Reply": after sharing a location the next text is the destination, after a
 * destination the next text is the origin. Rows older than 30 min are ignored.
 * Holds only a stop id or coordinates the person sent, nothing else about them.
 */
export const telegramConversas = pgTable("telegram_conversas", {
  chatId: text("chat_id").primaryKey(),
  /** "lat,lon" or a stop_id. */
  partida: text("partida"),
  nomePartida: text("nome_partida"),
  destino: text("destino"),
  /** Set while waiting for the description of an "Outro" report on this line ("" = line unknown). */
  relatoLinha: text("relato_linha"),
  atualizadoEm: instant("atualizado_em").notNull().defaultNow(),
});
