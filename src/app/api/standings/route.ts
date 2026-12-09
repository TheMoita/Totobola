import { desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  matches,
  predictionItems,
  predictions,
  rounds,
  users,
} from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";
import {
  computeStandings,
  scorePredictionSlip,
  type StandingsRoundEntry,
} from "@/lib/domain/scoring";
import { isRoundLocked } from "@/lib/domain/windows";
import { handleRouteError } from "@/lib/http";
import { ensureActiveSeasonAndDefaults } from "@/lib/services/round-service";
import { getActiveScoringRules } from "@/lib/services/scoring-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireSessionUser();
    const db = getDb();
    const nowUtc = new Date();
    const activeSeason = await ensureActiveSeasonAndDefaults();
    const rules = await getActiveScoringRules();

    const allUsers = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
      })
      .from(users);

    const seasonRounds = await db
      .select()
      .from(rounds)
      .where(eq(rounds.seasonId, activeSeason.id))
      .orderBy(desc(rounds.createdAt));

    const roundIds = seasonRounds.map((r) => r.id);
    const allMatches =
      roundIds.length > 0
        ? await db.select().from(matches).where(inArray(matches.roundId, roundIds))
        : [];
    const allPredictions =
      roundIds.length > 0
        ? await db
            .select()
            .from(predictions)
            .where(inArray(predictions.roundId, roundIds))
        : [];
    const predIds = allPredictions.map((p) => p.id);
    const allItems =
      predIds.length > 0
        ? await db
            .select()
            .from(predictionItems)
            .where(inArray(predictionItems.predictionId, predIds))
        : [];

    const matchesByRound = new Map<string, typeof allMatches>();
    for (const m of allMatches) {
      const list = matchesByRound.get(m.roundId) ?? [];
      list.push(m);
      matchesByRound.set(m.roundId, list);
    }

    const predsByRound = new Map<string, typeof allPredictions>();
    for (const p of allPredictions) {
      const list = predsByRound.get(p.roundId) ?? [];
      list.push(p);
      predsByRound.set(p.roundId, list);
    }

    const itemsByPred = new Map<string, typeof allItems>();
    for (const item of allItems) {
      const list = itemsByPred.get(item.predictionId) ?? [];
      list.push(item);
      itemsByPred.set(item.predictionId, list);
    }

    const userById = new Map(allUsers.map((u) => [u.id, u]));
    const roundEntries: StandingsRoundEntry[] = [];

    const history = seasonRounds.map((round) => {
      const rMatches = matchesByRound.get(round.id) ?? [];
      const rPreds = predsByRound.get(round.id) ?? [];
      const locked =
        isRoundLocked(round.lockTimeUtc, nowUtc) ||
        round.status === "LOCKED" ||
        round.status === "FINISHED";

      const scorableMatches = rMatches.map((m) => ({
        id: m.id,
        isExactScore: m.isExactScore,
        status: m.status,
        homeScore90: m.homeScore90,
        awayScore90: m.awayScore90,
      }));

      const scoredPreds = rPreds.map((pred) => {
        const items = itemsByPred.get(pred.id) ?? [];
        const slip = scorePredictionSlip(
          scorableMatches,
          items.map((it) => ({
            matchId: it.matchId,
            pick1: it.pick1,
            pickX: it.pickX,
            pick2: it.pick2,
            exactHome: it.exactHome,
            exactAway: it.exactAway,
          })),
          rules
        );

        return {
          userId: pred.userId,
          totalPoints: slip.totalPoints,
          hits1x2: slip.hits1x2,
          exactHits: slip.exactHits,
        };
      });

      if (locked) {
        roundEntries.push({
          category: round.category,
          predictions: scoredPreds,
        });
      }

      const finishedCount = rMatches.filter((m) => m.status === "FINISHED").length;

      return {
        id: round.id,
        roundNumber: round.roundNumber,
        category: round.category,
        weekKey: round.weekKey,
        status: locked && round.status === "OPEN" ? "LOCKED" : round.status,
        isLocked: locked,
        lockTimeUtc: round.lockTimeUtc.toISOString(),
        totalMatches: rMatches.length,
        finishedCount,
        scores: locked
          ? scoredPreds
              .map((sp) => {
                const u = userById.get(sp.userId);
                return {
                  userId: sp.userId,
                  displayName: u?.displayName ?? "Jogador",
                  avatarColor: u?.avatarColor ?? "#C8102E",
                  totalPoints: sp.totalPoints,
                  hits1x2: sp.hits1x2,
                  exactHits: sp.exactHits,
                };
              })
              .sort((a, b) => b.totalPoints - a.totalPoints)
          : [],
      };
    });

    return NextResponse.json(
      {
        seasonName: activeSeason.name,
        standings: {
          DOMESTIC: computeStandings(allUsers, roundEntries, "DOMESTIC"),
          EUROPEAN: computeStandings(allUsers, roundEntries, "EUROPEAN"),
          OVERALL: computeStandings(allUsers, roundEntries, "OVERALL"),
        },
        history,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    return handleRouteError(
      err,
      "Não foi possível calcular a classificação."
    );
  }
}
