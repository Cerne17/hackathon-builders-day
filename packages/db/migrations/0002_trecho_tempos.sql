CREATE TABLE "tracado_velocidades" (
	"shape_id" text NOT NULL,
	"faixa_min" integer NOT NULL,
	"mediana_mps" real NOT NULL,
	"n" integer NOT NULL,
	CONSTRAINT "tracado_velocidades_shape_id_faixa_min_pk" PRIMARY KEY("shape_id","faixa_min")
);
--> statement-breakpoint
CREATE TABLE "trecho_tempos" (
	"shape_id" text NOT NULL,
	"seq_de" integer NOT NULL,
	"faixa_min" integer NOT NULL,
	"mediana_s" real NOT NULL,
	"p10_s" real NOT NULL,
	"p90_s" real NOT NULL,
	"n" integer NOT NULL,
	CONSTRAINT "trecho_tempos_shape_id_seq_de_faixa_min_pk" PRIMARY KEY("shape_id","seq_de","faixa_min")
);
--> statement-breakpoint
ALTER TABLE "tracado_velocidades" ADD CONSTRAINT "tracado_velocidades_shape_id_gtfs_shapes_shape_id_fk" FOREIGN KEY ("shape_id") REFERENCES "public"."gtfs_shapes"("shape_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trecho_tempos" ADD CONSTRAINT "trecho_tempos_shape_id_gtfs_shapes_shape_id_fk" FOREIGN KEY ("shape_id") REFERENCES "public"."gtfs_shapes"("shape_id") ON DELETE cascade ON UPDATE no action;