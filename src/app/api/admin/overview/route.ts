import { asc, desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { leaguesConfig, matches, rounds, syncLogs } from "@/db/schema";
import { requireAdminUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { ensureActiveSeasonAndDefaults } from "@/lib/services/round-service";
import { getActiveScoringRules } from "@/lib/services/scoring-service";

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
    const roundMatches =
      roundIds.length > 0
        ? await db
            .select()
            .from(matches)
            .where(inArray(matches.roundId, roundIds))
            .orderBy(asc(matches.slotNumber))
        : [];

    const matchesByRound = new Map<string, typeof roundMatches>();
    for (const m of roundMatches) {
      const list = matchesByRound.get(m.roundId) ?? [];
      list.push(m);
      matchesByRound.set(m.roundId, list);
    }

    return NextResponse.json({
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
        matches: (matchesByRound.get(r.id) ?? []).map((m) => ({
          ...m,
          kickoffUtc: m.kickoffUtc.toISOString(),
        })),
      })),
      scoringRules,
    });
  } catch (err) {
    return handleRouteError(
      err,
      "Não foi possível carregar o painel de administração."
    );
  }
}
