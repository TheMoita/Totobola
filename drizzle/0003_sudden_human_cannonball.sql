CREATE TABLE "match_preview_cache" (
	"espn_event_id" text PRIMARY KEY NOT NULL,
	"h2h_json" jsonb NOT NULL,
	"standings_json" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_match_stats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"espn_event_id" text NOT NULL,
	"league_slug" text NOT NULL,
	"competition_type" text NOT NULL,
	"season" text NOT NULL,
	"match_date" timestamp with time zone NOT NULL,
	"team_id" text NOT NULL,
	"team_name" text NOT NULL,
	"opponent_id" text NOT NULL,
	"opponent_name" text NOT NULL,
	"is_home" boolean NOT NULL,
	"goals_for" integer NOT NULL,
	"goals_against" integer NOT NULL,
	"result" text NOT NULL,
	"possession_pct" real,
	"total_shots" integer,
	"shots_on_target" integer,
	"blocked_shots" integer,
	"shot_pct" real,
	"corners" integer,
	"offsides" integer,
	"fouls" integer,
	"yellow_cards" integer,
	"red_cards" integer,
	"saves" integer,
	"pass_pct" real,
	"accurate_passes" integer,
	"total_passes" integer,
	"total_tackles" integer,
	"effective_tackles" integer,
	"penalty_goals" integer,
	"penalty_shots" integer
);
--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "home_team_id" text;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "away_team_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "team_match_stats_event_team_idx" ON "team_match_stats" USING btree ("espn_event_id","team_id");--> statement-breakpoint
CREATE INDEX "team_match_stats_team_season_idx" ON "team_match_stats" USING btree ("team_id","season");--> statement-breakpoint
CREATE INDEX "team_match_stats_team_league_season_idx" ON "team_match_stats" USING btree ("team_id","league_slug","season");--> statement-breakpoint
CREATE INDEX "team_match_stats_match_date_idx" ON "team_match_stats" USING btree ("match_date");