import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  matches,
  predictionItems,
  predictions,
  rounds,
  scoringRules,
} from "@/db/schema";
import {
  DEFAULT_SCORING_RULES,
  scorePredictionSlip,
  type ScoringRulesConfig,
} from "@/lib/domain/scoring";
import { isRoundLocked } from "@/lib/domain/windows";

export async function getActiveScoringRules(): Promise<ScoringRulesConfig> {
  const db = getDb();
  const [rule] = await db.select().from(scoringRules).limit(1);
  if (!rule) {
    return DEFAULT_SCORING_RULES;
  }
  return {
    points1x2: rule.points1x2,
    pointsDupla: rule.pointsDupla,
    pointsExactScore: rule.pointsExactScore,
    exactMatchOutcomeFallback: rule.exactMatchOutcomeFallback,
  };
}

export async function recalculateRoundScores(roundId: string): Promise<{
  updatedPredictions: number;
  roundStatus: "OPEN" | "LOCKED" | "FINISHED";
  finishedCount: number;
  totalMatches: number;
}> {
  const db = getDb();

  const [round] = await db
    .select()
    .from(rounds)
    .where(eq(rounds.id, roundId))
    .limit(1);

  if (!round) {
    throw new Error(`Jornada não encontrada: ${roundId}`);
  }

  const roundMatches = await db
    .select()
    .from(matches)
    .where(eq(matches.roundId, roundId));

  const roundPredictions = await db
    .select()
    .from(predictions)
    .where(eq(predictions.roundId, roundId));

  const rules = await getActiveScoringRules();

  if (roundPredictions.length > 0) {
    const predictionIds = roundPredictions.map((p) => p.id);
    const allItems = await db
      .select()
      .from(predictionItems)
      .where(inArray(predictionItems.predictionId, predictionIds));

    const itemsByPrediction = new Map<string, typeof allItems>();
    for (const item of allItems) {
      const list = itemsByPrediction.get(item.predictionId) ?? [];
      list.push(item);
      itemsByPrediction.set(item.predictionId, list);
    }

    for (const pred of roundPredictions) {
      const items = itemsByPrediction.get(pred.id) ?? [];
      const slipScore = scorePredictionSlip(
        roundMatches.map((m) => ({
          id: m.id,
          isExactScore: m.isExactScore,
          status: m.status,
          homeScore90: m.homeScore90,
          awayScore90: m.awayScore90,
        })),
        items.map((item) => ({
          matchId: item.matchId,
          pick1: item.pick1,
          pickX: item.pickX,
          pick2: item.pick2,
          exactHome: item.exactHome,
          exactAway: item.exactAway,
        })),
        rules
      );

      const pointsByMatchId = new Map(
        slipScore.itemResults.map((r) => [r.matchId, r.pointsEarned])
      );

      for (const item of items) {
        const nextPoints = pointsByMatchId.get(item.matchId) ?? 0;
        if (item.pointsEarned !== nextPoints) {
          await db
            .update(predictionItems)
            .set({ pointsEarned: nextPoints })
            .where(eq(predictionItems.id, item.id));
        }
      }

      if (pred.totalPoints !== slipScore.totalPoints) {
        await db
          .update(predictions)
          .set({ totalPoints: slipScore.totalPoints })
          .where(eq(predictions.id, pred.id));
      }
    }
  }

  const totalMatches = roundMatches.length;
  const finishedCount = roundMatches.filter(
    (m) => m.status === "FINISHED"
  ).length;

  let nextStatus: "OPEN" | "LOCKED" | "FINISHED" = round.status;
  if (totalMatches > 0 && finishedCount === totalMatches) {
    nextStatus = "FINISHED";
  } else if (isRoundLocked(round.lockTimeUtc)) {
    nextStatus = "LOCKED";
  } else {
    nextStatus = "OPEN";
  }

  if (nextStatus !== round.status) {
    await db
      .update(rounds)
      .set({ status: nextStatus })
      .where(eq(rounds.id, roundId));
  }

  return {
    updatedPredictions: roundPredictions.length,
    roundStatus: nextStatus,
    finishedCount,
    totalMatches,
  };
}
