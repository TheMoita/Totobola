import { asc, desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { leaguesConfig, matches, predictions, rounds, syncLogs } from "@/db/schema";
import { requireAdminUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { ensureActiveSeasonAndDefaults } from "@/lib/services/round-service";
import { getActiveScoringRules } from "@/lib/services/scoring-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAdminUser();
    const db = getDb();
    const activeSeason = await ensureActiveSeasonAndDefaults();

    const [leagues, recentLogs, seasonRounds, scoringRules] = await Promise.all([
      db
        .select()
        .from(leaguesConfig)
        .orderBy(asc(leaguesConfig.category), asc(leaguesConfig.slug)),
      db.select().from(syncLogs).orderBy(desc(syncLogs.createdAt)).limit(25),
      db
        .select()
        .from(rounds)
        .where(eq(rounds.seasonId, activeSeason.id))
        .orderBy(desc(rounds.createdAt))
        .limit(8),
      getActiveScoringRules(),
    ]);

    const roundIds = seasonRounds.map((r) => r.id);
    const [roundMatches, roundPredictions] =
      roundIds.length > 0
        ? await Promise.all([
            db
              .select()
              .from(matches)
              .where(inArray(matches.roundId, roundIds))
              .orderBy(asc(matches.slotNumber)),
            db
              .select({ id: predictions.id, roundId: predictions.roundId })
              .from(predictions)
              .where(inArray(predictions.roundId, roundIds)),
          ])
        : [[], []];

    const matchesByRound = new Map<string, typeof roundMatches>();
    for (const m of roundMatches) {
      const list = matchesByRound.get(m.roundId) ?? [];
      list.push(m);
      matchesByRound.set(m.roundId, list);
    }

    const predictionsCountByRound = new Map<string, number>();
    for (const p of roundPredictions) {
      predictionsCountByRound.set(
        p.roundId,
        (predictionsCountByRound.get(p.roundId) ?? 0) + 1
      );
    }

    return NextResponse.json(
      {
        leagues: leagues.map((l) => ({
          ...l,
          updatedAt: l.updatedAt.toISOString(),
        })),
        syncLogs: recentLogs.map((log) => ({
          ...log,
          createdAt: log.createdAt.toISOString(),
        })),
        rounds: seasonRounds.map((r) => ({
          ...r,
          lockTimeUtc: r.lockTimeUtc.toISOString(),
          createdAt: r.createdAt.toISOString(),
          predictionsCount: predictionsCountByRound.get(r.id) ?? 0,
          matches: (matchesByRound.get(r.id) ?? []).map((m) => ({
            ...m,
            kickoffUtc: m.kickoffUtc.toISOString(),
          })),
        })),
        scoringRules,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    return handleRouteError(
      err,
      "Não foi possível carregar o painel de administração."
    );
  }
}
