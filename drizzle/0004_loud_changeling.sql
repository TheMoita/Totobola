ALTER TABLE "scoring_rules" ALTER COLUMN "points_1x2" SET DEFAULT 3;--> statement-breakpoint
ALTER TABLE "scoring_rules" ADD COLUMN "points_dupla" integer DEFAULT 2 NOT NULL;