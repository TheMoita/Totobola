import "dotenv/config";
import { count } from "drizzle-orm";
import { getDb } from "./index";
import { leaguesConfig, scoringRules, seasons } from "./schema";
import { DEFAULT_LEAGUES } from "../lib/leagues";

async function seed() {
  const db = getDb();

  await db
    .insert(seasons)
    .values({
      name: "2026/27",
      isActive: true,
    })
    .onConflictDoNothing({ target: seasons.name });

  const [{ value: rulesCount }] = await db
    .select({ value: count() })
    .from(scoringRules);

  if (rulesCount === 0) {
    await db.insert(scoringRules).values({
      points1x2: 1,
      pointsExactScore: 3,
      exactMatchOutcomeFallback: false,
    });
  }

  await db
    .insert(leaguesConfig)
    .values(
      DEFAULT_LEAGUES.map((league) => ({
        slug: league.slug,
        name: league.name,
        category: league.category,
        isEnabled: league.defaultEnabled,
        lastSyncStatus: league.defaultEnabled ? null : "unavailable",
        lastError: league.defaultNote ?? null,
      }))
    )
    .onConflictDoNothing({ target: leaguesConfig.slug });

  console.log("Seed concluído: época 2026/27, regras de pontuação e 12 ligas.");
}

seed().catch((err) => {
  console.error("Erro ao executar seed:", err);
  process.exit(1);
});
