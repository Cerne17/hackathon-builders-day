CREATE TABLE "recorrencia_eventos" (
	"dia" text NOT NULL,
	"id_evento" text NOT NULL,
	"detectado_em" timestamp with time zone NOT NULL,
	"tipo" "tipo_evento" NOT NULL,
	"servico" text NOT NULL,
	"stop_id" text,
	"confianca" real NOT NULL,
	CONSTRAINT "recorrencia_eventos_dia_id_evento_pk" PRIMARY KEY("dia","id_evento")
);
--> statement-breakpoint
CREATE INDEX "recorrencia_servico_idx" ON "recorrencia_eventos" USING btree ("servico","tipo");