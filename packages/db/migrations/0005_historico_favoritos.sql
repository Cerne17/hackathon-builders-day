CREATE TYPE "public"."tipo_favorito" AS ENUM('ponto', 'linha');--> statement-breakpoint
CREATE TABLE "favoritos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" text NOT NULL,
	"tipo" "tipo_favorito" NOT NULL,
	"ref" text NOT NULL,
	"rotulo" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trajetos_historico" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" text NOT NULL,
	"de" text NOT NULL,
	"para" text NOT NULL,
	"consultado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "favoritos" ADD CONSTRAINT "favoritos_usuario_id_auth_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."auth_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trajetos_historico" ADD CONSTRAINT "trajetos_historico_usuario_id_auth_user_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."auth_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "favoritos_usuario_ref_idx" ON "favoritos" USING btree ("usuario_id","tipo","ref");--> statement-breakpoint
CREATE INDEX "trajetos_historico_usuario_idx" ON "trajetos_historico" USING btree ("usuario_id","consultado_em");