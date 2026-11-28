CREATE TYPE "public"."tipo_dia" AS ENUM('util', 'sabado', 'domingo');--> statement-breakpoint
CREATE TABLE "gtfs_headways" (
	"shape_id" text NOT NULL,
	"dia" "tipo_dia" NOT NULL,
	"inicio_s" integer NOT NULL,
	"fim_s" integer NOT NULL,
	"headway_s" integer NOT NULL,
	CONSTRAINT "gtfs_headways_shape_id_dia_inicio_s_pk" PRIMARY KEY("shape_id","dia","inicio_s")
);
--> statement-breakpoint
CREATE TABLE "gtfs_routes" (
	"route_id" text PRIMARY KEY NOT NULL,
	"agency_id" text,
	"short_name" text NOT NULL,
	"long_name" text,
	"route_type" integer NOT NULL,
	"color" text,
	"text_color" text
);
--> statement-breakpoint
CREATE TABLE "gtfs_shape_stops" (
	"shape_id" text NOT NULL,
	"seq" integer NOT NULL,
	"stop_id" text NOT NULL,
	"dist_m" real NOT NULL,
	"offset_s" integer NOT NULL,
	CONSTRAINT "gtfs_shape_stops_shape_id_seq_pk" PRIMARY KEY("shape_id","seq")
);
--> statement-breakpoint
CREATE TABLE "gtfs_shapes" (
	"shape_id" text PRIMARY KEY NOT NULL,
	"route_id" text NOT NULL,
	"direction_id" integer,
	"headsign" text,
	"trip_id" text NOT NULL,
	"comprimento_m" real NOT NULL,
	"pontos" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gtfs_stops" (
	"stop_id" text PRIMARY KEY NOT NULL,
	"stop_code" text,
	"stop_name" text NOT NULL,
	"lat" double precision NOT NULL,
	"lon" double precision NOT NULL,
	"location_type" integer DEFAULT 0 NOT NULL,
	"parent_station" text
);
--> statement-breakpoint
ALTER TABLE "gtfs_headways" ADD CONSTRAINT "gtfs_headways_shape_id_gtfs_shapes_shape_id_fk" FOREIGN KEY ("shape_id") REFERENCES "public"."gtfs_shapes"("shape_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gtfs_shape_stops" ADD CONSTRAINT "gtfs_shape_stops_shape_id_gtfs_shapes_shape_id_fk" FOREIGN KEY ("shape_id") REFERENCES "public"."gtfs_shapes"("shape_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gtfs_shape_stops" ADD CONSTRAINT "gtfs_shape_stops_stop_id_gtfs_stops_stop_id_fk" FOREIGN KEY ("stop_id") REFERENCES "public"."gtfs_stops"("stop_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gtfs_shapes" ADD CONSTRAINT "gtfs_shapes_route_id_gtfs_routes_route_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."gtfs_routes"("route_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gtfs_shape_stops_stop_idx" ON "gtfs_shape_stops" USING btree ("stop_id");--> statement-breakpoint
CREATE INDEX "gtfs_shapes_route_idx" ON "gtfs_shapes" USING btree ("route_id");--> statement-breakpoint
CREATE INDEX "gtfs_stops_lat_lon_idx" ON "gtfs_stops" USING btree ("lat","lon");