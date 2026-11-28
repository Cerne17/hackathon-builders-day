CREATE TYPE "public"."status_incidente" AS ENUM('aberto', 'triado', 'decidido', 'descartado');--> statement-breakpoint
ALTER TYPE "public"."tipo_evento" ADD VALUE 'gps_mudo';--> statement-breakpoint
CREATE TABLE "incidentes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trecho" text NOT NULL,
	"janela_inicio" timestamp with time zone NOT NULL,
	"janela_fim" timestamp with time zone NOT NULL,
	"tipo_principal" "tipo_evento" NOT NULL,
	"servicos" text[] NOT NULL,
	"prioridade" real NOT NULL,
	"status" "status_incidente" DEFAULT 'aberto' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "posicoes_replay" (
	"instante" timestamp with time zone NOT NULL,
	"id_veiculo" text NOT NULL,
	"servico" text,
	"sentido" text,
	"shape_id" text,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"velocidade" real,
	"registrado_em" timestamp with time zone NOT NULL,
	"idade_s" integer NOT NULL,
	CONSTRAINT "posicoes_replay_instante_id_veiculo_pk" PRIMARY KEY("instante","id_veiculo")
);
--> statement-breakpoint
CREATE TABLE "relogio_simulado" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"instante_base" timestamp with time zone NOT NULL,
	"ancora_real" timestamp with time zone NOT NULL,
	"velocidade" real DEFAULT 1 NOT NULL,
	"pausado" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "eventos" ADD COLUMN "id_incidente" uuid;--> statement-breakpoint
CREATE INDEX "incidentes_fila_idx" ON "incidentes" USING btree ("status","prioridade");--> statement-breakpoint
CREATE INDEX "posicoes_replay_servico_idx" ON "posicoes_replay" USING btree ("servico","instante");--> statement-breakpoint
ALTER TABLE "eventos" ADD CONSTRAINT "eventos_id_incidente_incidentes_id_fk" FOREIGN KEY ("id_incidente") REFERENCES "public"."incidentes"("id") ON DELETE no action ON UPDATE no action;