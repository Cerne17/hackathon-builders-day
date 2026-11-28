CREATE TABLE "telegram_conversas" (
	"chat_id" text PRIMARY KEY NOT NULL,
	"partida" text,
	"nome_partida" text,
	"destino" text,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
