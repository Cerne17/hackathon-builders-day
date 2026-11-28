CREATE TABLE "smtr_detector_cursores" (
	"modal" text NOT NULL,
	"gtfs_versao" text NOT NULL,
	"processado_ate" timestamp with time zone NOT NULL,
	CONSTRAINT "smtr_detector_cursores_modal_gtfs_versao_pk" PRIMARY KEY("modal","gtfs_versao")
);
--> statement-breakpoint
ALTER TABLE "eventos" ADD COLUMN "modal_smtr" text;--> statement-breakpoint
ALTER TABLE "eventos" ADD COLUMN "gtfs_versao" text;--> statement-breakpoint
ALTER TABLE "eventos" ADD COLUMN "route_id_smtr" text;--> statement-breakpoint
ALTER TABLE "eventos" ADD COLUMN "aviso_retirado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "eventos" ADD COLUMN "aviso_retirado_por" text;--> statement-breakpoint
ALTER TABLE "posicoes_ao_vivo" ADD COLUMN "shape_candidato_id" text;