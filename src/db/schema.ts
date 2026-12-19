import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const competitionCategoryEnum = pgEnum("competition_category", [
  "DOMESTIC",
  "EUROPEAN",
]);

export const roundStatusEnum = pgEnum("round_status", [
  "OPEN",
  "LOCKED",
  "FINISHED",
]);

export const matchStatusEnum = pgEnum("match_status", [
  "SCHEDULED",
  "IN_PROGRESS",
  "FINISHED",
  "POSTPONED",
  "CANCELED",
]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  avatarColor: text("avatar_color").notNull().default("#10b981"),
  isAdmin: boolean("is_admin").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const seasons = pgTable("seasons", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull().unique(),
  isActive: boolean("is_active").notNull().default(false),
});

export const leaguesConfig = pgTable("leagues_config", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  category: competitionCategoryEnum("category").notNull(),
  isEnabled: boolean("is_enabled").notNull().default(true),
  lastSyncStatus: text("last_sync_status"),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const scoringRules = pgTable("scoring_rules", {
  id: serial("id").primaryKey(),
  points1x2: integer("points_1x2").notNull().default(3),
  pointsDupla: integer("points_dupla").notNull().default(2),
  pointsExactScore: integer("points_exact_score").notNull().default(5),
  exactMatchOutcomeFallback: boolean("exact_match_outcome_fallback")
    .notNull()
    .default(true),
});

export const rounds = pgTable(
  "rounds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    roundNumber: integer("round_number").notNull(),
    category: competitionCategoryEnum("category").notNull(),
    weekKey: text("week_key").notNull(),
    status: roundStatusEnum("status").notNull().default("OPEN"),
    lateEntryOpen: boolean("late_entry_open").notNull().default(false),
    lockTimeUtc: timestamp("lock_time_utc", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("rounds_season_category_week_idx").on(
      table.seasonId,
      table.category,
      table.weekKey
    ),
  ]
);

export const matches = pgTable(
  "matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roundId: uuid("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    slotNumber: integer("slot_number").notNull(),
    isExactScore: boolean("is_exact_score").notNull().default(false),
    espnEventId: text("espn_event_id").notNull(),
    leagueSlug: text("league_slug")
      .notNull()
      .references(() => leaguesConfig.slug),
    homeTeam: text("home_team").notNull(),
    awayTeam: text("away_team").notNull(),
    homeTeamId: text("home_team_id"),
    awayTeamId: text("away_team_id"),
    homeLogo: text("home_logo"),
    awayLogo: text("away_logo"),
    kickoffUtc: timestamp("kickoff_utc", { withTimezone: true }).notNull(),
    status: matchStatusEnum("status").notNull().default("SCHEDULED"),
    homeScore90: integer("home_score_90"),
    awayScore90: integer("away_score_90"),
    manualOverride: boolean("manual_override").notNull().default(false),
  },
  (table) => [
    uniqueIndex("matches_round_slot_idx").on(table.roundId, table.slotNumber),
    uniqueIndex("matches_round_espn_event_idx").on(table.roundId, table.espnEventId),
  ]
);

export const predictions = pgTable(
  "predictions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roundId: uuid("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    totalPoints: integer("total_points").notNull().default(0),
  },
  (table) => [
    uniqueIndex("predictions_round_user_idx").on(table.roundId, table.userId),
  ]
);

export const predictionItems = pgTable(
  "prediction_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    predictionId: uuid("prediction_id")
      .notNull()
      .references(() => predictions.id, { onDelete: "cascade" }),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    pick1: boolean("pick_1").notNull().default(false),
    pickX: boolean("pick_x").notNull().default(false),
    pick2: boolean("pick_2").notNull().default(false),
    exactHome: integer("exact_home"),
    exactAway: integer("exact_away"),
    pointsEarned: integer("points_earned").notNull().default(0),
  },
  (table) => [
    uniqueIndex("prediction_items_pred_match_idx").on(
      table.predictionId,
      table.matchId
    ),
  ]
);

export const syncLogs = pgTable("sync_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  jobName: text("job_name").notNull(),
  status: text("status").notNull(),
  details: text("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const roundReminders = pgTable(
  "round_reminders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roundId: uuid("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reminderType: text("reminder_type").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("round_reminders_round_user_type_idx").on(
      table.roundId,
      table.userId,
      table.reminderType
    ),
  ]
);

export const teamMatchStats = pgTable(
  "team_match_stats",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    espnEventId: text("espn_event_id").notNull(),
    leagueSlug: text("league_slug").notNull(),
    competitionType: text("competition_type").notNull(),
    season: text("season").notNull(),
    matchDate: timestamp("match_date", { withTimezone: true }).notNull(),
    teamId: text("team_id").notNull(),
    teamName: text("team_name").notNull(),
    opponentId: text("opponent_id").notNull(),
    opponentName: text("opponent_name").notNull(),
    isHome: boolean("is_home").notNull(),
    goalsFor: integer("goals_for").notNull(),
    goalsAgainst: integer("goals_against").notNull(),
    result: text("result").notNull(),
    possessionPct: real("possession_pct"),
    totalShots: integer("total_shots"),
    shotsOnTarget: integer("shots_on_target"),
    blockedShots: integer("blocked_shots"),
    shotPct: real("shot_pct"),
    corners: integer("corners"),
    offsides: integer("offsides"),
    fouls: integer("fouls"),
    yellowCards: integer("yellow_cards"),
    redCards: integer("red_cards"),
    saves: integer("saves"),
    passPct: real("pass_pct"),
    accuratePasses: integer("accurate_passes"),
    totalPasses: integer("total_passes"),
    totalTackles: integer("total_tackles"),
    effectiveTackles: integer("effective_tackles"),
    penaltyGoals: integer("penalty_goals"),
    penaltyShots: integer("penalty_shots"),
  },
  (table) => [
    uniqueIndex("team_match_stats_event_team_idx").on(
      table.espnEventId,
      table.teamId
    ),
    index("team_match_stats_team_season_idx").on(table.teamId, table.season),
    index("team_match_stats_team_league_season_idx").on(
      table.teamId,
      table.leagueSlug,
      table.season
    ),
    index("team_match_stats_match_date_idx").on(table.matchDate),
  ]
);

export const matchPreviewCache = pgTable("match_preview_cache", {
  espnEventId: text("espn_event_id").primaryKey(),
  h2hJson: jsonb("h2h_json").notNull(),
  standingsJson: jsonb("standings_json").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export type User = typeof users.$inferSelect;
export type Season = typeof seasons.$inferSelect;
export type LeagueConfig = typeof leaguesConfig.$inferSelect;
export type ScoringRule = typeof scoringRules.$inferSelect;
export type Round = typeof rounds.$inferSelect;
export type Match = typeof matches.$inferSelect;
export type Prediction = typeof predictions.$inferSelect;
export type PredictionItem = typeof predictionItems.$inferSelect;
export type SyncLog = typeof syncLogs.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type RoundReminderRow = typeof roundReminders.$inferSelect;
export type TeamMatchStatRow = typeof teamMatchStats.$inferSelect;
export type NewTeamMatchStatRow = typeof teamMatchStats.$inferInsert;
export type MatchPreviewCacheRow = typeof matchPreviewCache.$inferSelect;
