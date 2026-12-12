import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();
import { eq } from "drizzle-orm";
import { getDb } from "./index";
import { leaguesConfig, scoringRules, seasons } from "./schema";
import { DEFAULT_SCORING_RULES } from "../lib/domain/scoring";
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

  const [existingRule] = await db.select().from(scoringRules).limit(1);

  if (existingRule) {
    await db
      .update(scoringRules)
      .set({
        points1x2: DEFAULT_SCORING_RULES.points1x2,
        pointsDupla: DEFAULT_SCORING_RULES.pointsDupla,
        pointsExactScore: DEFAULT_SCORING_RULES.pointsExactScore,
        exactMatchOutcomeFallback:
          DEFAULT_SCORING_RULES.exactMatchOutcomeFallback,
      })
      .where(eq(scoringRules.id, existingRule.id));
  } else {
    await db.insert(scoringRules).values({
      points1x2: DEFAULT_SCORING_RULES.points1x2,
      pointsDupla: DEFAULT_SCORING_RULES.pointsDupla,
      pointsExactScore: DEFAULT_SCORING_RULES.pointsExactScore,
      exactMatchOutcomeFallback:
        DEFAULT_SCORING_RULES.exactMatchOutcomeFallback,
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

  console.log(
    "Seed concluído: época 2026/27, regras de pontuação (Simples=3, Dupla=2, Exato=5, Desfecho=3) e 12 ligas."
  );
}

seed().catch((err) => {
  console.error("Erro ao executar seed:", err);
  process.exit(1);
});
