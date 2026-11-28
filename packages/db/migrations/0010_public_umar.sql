CREATE TYPE "public"."fonte_dados" AS ENUM('demonstracao', 'ao_vivo');--> statement-breakpoint
CREATE TABLE "posicoes_ao_vivo" (
	"instante" timestamp with time zone NOT NULL,
	"id_veiculo" text NOT NULL,
	"servico" text,
	"sentido" text,
	"shape_id" text,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"velocidade" real,
	"registrado_em" timestamp with time zone NOT NULL,
	"publicado_em" timestamp with time zone NOT NULL,
	"versao_gtfs" text NOT NULL,
	"modal" text NOT NULL,
	"vinculo" text NOT NULL,
	CONSTRAINT "posicoes_ao_vivo_id_veiculo_registrado_em_versao_gtfs_pk" PRIMARY KEY("id_veiculo","registrado_em","versao_gtfs")
);
--> statement-breakpoint
CREATE TABLE "smtr_catalogos" (
	"versao" text PRIMARY KEY NOT NULL,
	"viagens" jsonb NOT NULL,
	"formas_hash" text NOT NULL,
	"carregado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "smtr_feeds" (
	"modal" text PRIMARY KEY NOT NULL,
	"token" uuid,
	"lease_ate" timestamp with time zone,
	"proxima_tentativa" timestamp with time zone DEFAULT now() NOT NULL,
	"estado" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "decisoes" ADD COLUMN "vigencia_inicio" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "decisoes" ADD COLUMN "vigencia_fim" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "decisoes" ADD COLUMN "retirado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "eventos" ADD COLUMN "fonte" "fonte_dados" DEFAULT 'demonstracao' NOT NULL;--> statement-breakpoint
ALTER TABLE "incidentes" ADD COLUMN "fonte" "fonte_dados" DEFAULT 'demonstracao' NOT NULL;--> statement-breakpoint
ALTER TABLE "relatos" ADD COLUMN "fonte" "fonte_dados" DEFAULT 'demonstracao' NOT NULL;--> statement-breakpoint
ALTER TABLE "relogio_simulado" ADD COLUMN "fonte" "fonte_dados" DEFAULT 'demonstracao' NOT NULL;--> statement-breakpoint
ALTER TABLE "relogio_simulado" ADD COLUMN "versao_gtfs" text DEFAULT 'evento' NOT NULL;--> statement-breakpoint
ALTER TABLE "relogio_simulado" ADD COLUMN "revisao" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX "posicoes_vivo_instante_idx" ON "posicoes_ao_vivo" USING btree ("instante");--> statement-breakpoint
CREATE INDEX "posicoes_vivo_linha_idx" ON "posicoes_ao_vivo" USING btree ("servico","instante");--> statement-breakpoint
CREATE INDEX "posicoes_vivo_shape_idx" ON "posicoes_ao_vivo" USING btree ("shape_id","instante");