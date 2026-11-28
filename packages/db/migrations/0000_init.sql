CREATE TYPE "public"."decisao_humana" AS ENUM('aceitou', 'rejeitou', 'ajustou');--> statement-breakpoint
CREATE TYPE "public"."recomendacao" AS ENUM('avisar', 'nao_avisar');--> statement-breakpoint
CREATE TYPE "public"."status_run" AS ENUM('running', 'waiting_human', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."tipo_evento" AS ENUM('atraso', 'viagem_nao_saiu', 'desvio', 'comboio', 'buraco');--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent" text NOT NULL,
	"model" text NOT NULL,
	"input" jsonb NOT NULL,
	"output" jsonb,
	"status" "status_run" DEFAULT 'running' NOT NULL,
	"error" text,
	"input_tokens" integer,
	"output_tokens" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "agent_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"step_index" integer NOT NULL,
	"kind" text NOT NULL,
	"tool_name" text,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "decisoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"triagem_id" uuid NOT NULL,
	"decisao_humana" "decisao_humana" NOT NULL,
	"operador" text NOT NULL,
	"decidido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"texto_final" text
);
--> statement-breakpoint
CREATE TABLE "eventos" (
	"id_evento" text PRIMARY KEY NOT NULL,
	"detectado_em" timestamp with time zone NOT NULL,
	"tipo" "tipo_evento" NOT NULL,
	"servico" text NOT NULL,
	"id_veiculo" text,
	"stop_id" text,
	"descricao" text NOT NULL,
	"evidencia" text NOT NULL,
	"confianca" real NOT NULL,
	"modelo_detector" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "triagens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"id_evento" text NOT NULL,
	"avaliado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"modelo_triagem" text NOT NULL,
	"confianca_triagem" real NOT NULL,
	"recomendacao" "recomendacao" NOT NULL,
	"texto_sugerido" text,
	"justificativa" text NOT NULL,
	"run_id" uuid
);
--> statement-breakpoint
ALTER TABLE "agent_steps" ADD CONSTRAINT "agent_steps_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisoes" ADD CONSTRAINT "decisoes_triagem_id_triagens_id_fk" FOREIGN KEY ("triagem_id") REFERENCES "public"."triagens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "triagens" ADD CONSTRAINT "triagens_id_evento_eventos_id_evento_fk" FOREIGN KEY ("id_evento") REFERENCES "public"."eventos"("id_evento") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "triagens" ADD CONSTRAINT "triagens_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_steps_run_idx" ON "agent_steps" USING btree ("run_id","step_index");--> statement-breakpoint
CREATE INDEX "eventos_servico_idx" ON "eventos" USING btree ("servico","detectado_em");