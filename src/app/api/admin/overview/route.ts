import { asc, desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  leaguesConfig,
  matches,
  predictions,
  rounds,
  syncLogs,
  users,
} from "@/db/schema";
import { requireAdminUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import {
  getBettableMatches,
  getEffectiveRoundStatus,
  isLateEntryActive,
} from "@/lib/late-entry";
import { syncLateEntryAutoClose } from "@/lib/services/late-entry-service";
import { ensureActiveSeasonAndDefaults } from "@/lib/services/round-service";
import { getActiveScoringRules } from "@/lib/services/scoring-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAdminUser();
    const db = getDb();
    const activeSeason = await ensureActiveSeasonAndDefaults();

    const nowUtc = new Date();
    const [leagues, recentLogs, seasonRounds, scoringRules, allUsers] =
      await Promise.all([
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
        db
          .select({ id: users.id, displayName: users.displayName })
          .from(users)
          .orderBy(asc(users.displayName)),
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
              .select({
                id: predictions.id,
                roundId: predictions.roundId,
                userId: predictions.userId,
              })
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
    const submittedUserIdsByRound = new Map<string, Set<string>>();
    for (const p of roundPredictions) {
      predictionsCountByRound.set(
        p.roundId,
        (predictionsCountByRound.get(p.roundId) ?? 0) + 1
      );
      const set = submittedUserIdsByRound.get(p.roundId) ?? new Set<string>();
      set.add(p.userId);
      submittedUserIdsByRound.set(p.roundId, set);
    }

    const serializedRounds = await Promise.all(
      seasonRounds.map(async (r) => {
        const rMatches = matchesByRound.get(r.id) ?? [];
        const syncedLateEntryOpen = await syncLateEntryAutoClose(
          r,
          rMatches,
          nowUtc
        );
        const effectiveStatus = getEffectiveRoundStatus(r, nowUtc);
        const bettableMatchesCount = getBettableMatches(rMatches, nowUtc).length;
        const lateEntryActive = isLateEntryActive(
          { ...r, status: effectiveStatus, lateEntryOpen: syncedLateEntryOpen },
          rMatches,
          nowUtc
        );
        const submittedIds = submittedUserIdsByRound.get(r.id) ?? new Set();
        const missingUsers = allUsers
          .filter((u) => !submittedIds.has(u.id))
          .map((u) => u.displayName);

        return {
          ...r,
          status: effectiveStatus,
          lateEntryOpen: syncedLateEntryOpen,
          lateEntryActive,
          bettableMatchesCount,
          missingUsers,
          lockTimeUtc: r.lockTimeUtc.toISOString(),
          createdAt: r.createdAt.toISOString(),
          predictionsCount: predictionsCountByRound.get(r.id) ?? 0,
          matches: rMatches.map((m) => ({
            ...m,
            kickoffUtc: m.kickoffUtc.toISOString(),
          })),
        };
      })
    );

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
        rounds: serializedRounds,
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
