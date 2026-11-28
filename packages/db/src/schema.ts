/**
 * Database schema (source of truth). Change it here, then run
 * `pnpm --filter @repo/db db:generate` and commit the generated migration.
 *
 * Column names in `eventos`, `triagens` and `decisoes` follow the delivery
 * templates in docs/evento/mobilidade/modelos/, so a table exports straight
 * to the CSV the judges expect.
 */
import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const tipoEvento = pgEnum("tipo_evento", [
  "atraso",
  "viagem_nao_saiu",
  "desvio",
  "comboio",
  "buraco",
]);

export const recomendacao = pgEnum("recomendacao", ["avisar", "nao_avisar"]);

export const decisaoHumana = pgEnum("decisao_humana", ["aceitou", "rejeitou", "ajustou"]);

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
  },
  (t) => [index("eventos_servico_idx").on(t.servico, t.detectadoEm)],
);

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
});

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
