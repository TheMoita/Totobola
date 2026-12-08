CREATE TYPE "public"."competition_category" AS ENUM('DOMESTIC', 'EUROPEAN');--> statement-breakpoint
CREATE TYPE "public"."match_status" AS ENUM('SCHEDULED', 'IN_PROGRESS', 'FINISHED', 'POSTPONED', 'CANCELED');--> statement-breakpoint
CREATE TYPE "public"."round_status" AS ENUM('OPEN', 'LOCKED', 'FINISHED');--> statement-breakpoint
CREATE TABLE "leagues_config" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"category" "competition_category" NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"last_sync_status" text,
	"last_error" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"round_id" uuid NOT NULL,
	"slot_number" integer NOT NULL,
	"is_exact_score" boolean DEFAULT false NOT NULL,
	"espn_event_id" text NOT NULL,
	"league_slug" text NOT NULL,
	"home_team" text NOT NULL,
	"away_team" text NOT NULL,
	"home_logo" text,
	"away_logo" text,
	"kickoff_utc" timestamp with time zone NOT NULL,
	"status" "match_status" DEFAULT 'SCHEDULED' NOT NULL,
	"home_score_90" integer,
	"away_score_90" integer,
	"manual_override" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prediction_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prediction_id" uuid NOT NULL,
	"match_id" uuid NOT NULL,
	"pick_1" boolean DEFAULT false NOT NULL,
	"pick_x" boolean DEFAULT false NOT NULL,
	"pick_2" boolean DEFAULT false NOT NULL,
	"exact_home" integer,
	"exact_away" integer,
	"points_earned" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "predictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"round_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"total_points" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"round_number" integer NOT NULL,
	"category" "competition_category" NOT NULL,
	"week_key" text NOT NULL,
	"status" "round_status" DEFAULT 'OPEN' NOT NULL,
	"lock_time_utc" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scoring_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"points_1x2" integer DEFAULT 1 NOT NULL,
	"points_exact_score" integer DEFAULT 3 NOT NULL,
	"exact_match_outcome_fallback" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seasons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	CONSTRAINT "seasons_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "sync_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_name" text NOT NULL,
	"status" text NOT NULL,
	"details" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"display_name" text NOT NULL,
	"avatar_color" text DEFAULT '#10b981' NOT NULL,
	"is_admin" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_league_slug_leagues_config_slug_fk" FOREIGN KEY ("league_slug") REFERENCES "public"."leagues_config"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_items" ADD CONSTRAINT "prediction_items_prediction_id_predictions_id_fk" FOREIGN KEY ("prediction_id") REFERENCES "public"."predictions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_items" ADD CONSTRAINT "prediction_items_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "matches_round_slot_idx" ON "matches" USING btree ("round_id","slot_number");--> statement-breakpoint
CREATE UNIQUE INDEX "matches_round_espn_event_idx" ON "matches" USING btree ("round_id","espn_event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "prediction_items_pred_match_idx" ON "prediction_items" USING btree ("prediction_id","match_id");--> statement-breakpoint
CREATE UNIQUE INDEX "predictions_round_user_idx" ON "predictions" USING btree ("round_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rounds_season_category_week_idx" ON "rounds" USING btree ("season_id","category","week_key");