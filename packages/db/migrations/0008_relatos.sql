CREATE TYPE "public"."tipo_relato" AS ENUM('tiroteio', 'fogo', 'acidente', 'quebrou', 'desvio', 'assedio', 'atraso', 'nao_passou', 'lotado', 'nao_parou', 'outro');--> statement-breakpoint
CREATE TABLE "relatos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"instante" timestamp with time zone NOT NULL,
	"tipo" "tipo_relato" NOT NULL,
	"servico" text,
	"shape_id" text,
	"stop_id" text,
	"id_veiculo" text,
	"lat" double precision,
	"lon" double precision,
	"texto" text
);
--> statement-breakpoint
CREATE INDEX "relatos_servico_idx" ON "relatos" USING btree ("servico","instante");--> statement-breakpoint
CREATE INDEX "relatos_tipo_idx" ON "relatos" USING btree ("tipo","instante");