CREATE TYPE "public"."fonte_dados" AS ENUM('demonstracao', 'ao_vivo');--> statement-breakpoint
DROP INDEX "incidentes_fila_idx";--> statement-breakpoint
ALTER TABLE "eventos" ADD COLUMN "fonte" "fonte_dados" DEFAULT 'demonstracao' NOT NULL;--> statement-breakpoint
ALTER TABLE "incidentes" ADD COLUMN "fonte" "fonte_dados" DEFAULT 'demonstracao' NOT NULL;--> statement-breakpoint
ALTER TABLE "relatos" ADD COLUMN "fonte" "fonte_dados" DEFAULT 'demonstracao' NOT NULL;--> statement-breakpoint
ALTER TABLE "relogio_simulado" ADD COLUMN "fonte" "fonte_dados" DEFAULT 'demonstracao' NOT NULL;--> statement-breakpoint
CREATE INDEX "eventos_fonte_idx" ON "eventos" USING btree ("fonte","detectado_em");--> statement-breakpoint
CREATE INDEX "incidentes_fila_idx" ON "incidentes" USING btree ("fonte","status","prioridade");