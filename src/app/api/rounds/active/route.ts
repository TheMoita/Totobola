import { and, desc, eq, inArray } from "drizzle-orm";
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
import { getEuropeanWeekWindow } from "@/lib/domain/windows";
import { handleRouteError } from "@/lib/http";
import { syncLateEntryAutoClose } from "@/lib/services/late-entry-service";
import {
  serializeRoundForUser,
  type SerializedRoundPayload,
} from "@/lib/services/privacy";
import {
  ensureActiveSeasonAndDefaults,
  getLatestEspnAlert,
  getManualSyncCooldownRemainingSeconds,
} from "@/lib/services/round-service";
import { getActiveScoringRules } from "@/lib/services/scoring-service";

export const dynamic = "force-dynamic";

async function loadAndSerializeRound(
  roundRow: typeof rounds.$inferSelect,
  allUsers: Array<{ id: string; displayName: string; avatarColor: string }>,
  currentUserId: string,
  nowUtc: Date
): Promise<SerializedRoundPayload> {
  const db = getDb();

  const roundMatches = await db
    .select()
    .from(matches)
    .where(eq(matches.roundId, roundRow.id));

  const roundPredictions = await db
    .select()
    .from(predictions)
    .where(eq(predictions.roundId, roundRow.id));

  const predictionIds = roundPredictions.map((p) => p.id);
  const items =
    predictionIds.length > 0
      ? await db
          .select()
          .from(predictionItems)
          .where(inArray(predictionItems.predictionId, predictionIds))
      : [];

  const syncedLateEntryOpen = await syncLateEntryAutoClose(
    roundRow,
    roundMatches,
    nowUtc
  );

  return serializeRoundForUser({
    round: { ...roundRow, lateEntryOpen: syncedLateEntryOpen },
    matches: roundMatches,
    allUsers,
    predictions: roundPredictions,
    predictionItems: items,
    currentUserId,
    nowUtc,
  });
}

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const db = getDb();
    const nowUtc = new Date();
    const { searchParams } = new URL(request.url);
    const requestedRoundId = searchParams.get("roundId");

    const activeSeason = await ensureActiveSeasonAndDefaults();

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
      .orderBy(desc(rounds.roundNumber), desc(rounds.createdAt));

    const domesticNonFinished = seasonRounds.find(
      (r) => r.category === "DOMESTIC" && r.status !== "FINISHED"
    );
    const domesticLatest =
      domesticNonFinished ??
      seasonRounds.find((r) => r.category === "DOMESTIC") ??
      null;

    const currentEuroWeekKey = getEuropeanWeekWindow(nowUtc).weekKey;
    const euroNonFinished = seasonRounds.find(
      (r) => r.category === "EUROPEAN" && r.status !== "FINISHED"
    );
    const euroCurrentWeek = seasonRounds.find(
      (r) => r.category === "EUROPEAN" && r.weekKey === currentEuroWeekKey
    );
    const europeanActive = euroNonFinished ?? euroCurrentWeek ?? null;

    let selectedRow: typeof rounds.$inferSelect | null = null;
    if (requestedRoundId) {
      const [found] = await db
        .select()
        .from(rounds)
        .where(and(eq(rounds.id, requestedRoundId), eq(rounds.seasonId, activeSeason.id)))
        .limit(1);
      selectedRow = found ?? null;
    }

    const [
      activeDomestic,
      activeEuropean,
      selectedRound,
      espnAlert,
      scoringRules,
      manualSyncCooldownSeconds,
    ] = await Promise.all([
      domesticLatest
        ? loadAndSerializeRound(domesticLatest, allUsers, user.id, nowUtc)
        : Promise.resolve(null),
      europeanActive
        ? loadAndSerializeRound(europeanActive, allUsers, user.id, nowUtc)
        : Promise.resolve(null),
      selectedRow
        ? loadAndSerializeRound(selectedRow, allUsers, user.id, nowUtc)
        : Promise.resolve(null),
      getLatestEspnAlert(),
      getActiveScoringRules(),
      getManualSyncCooldownRemainingSeconds(),
    ]);

    return NextResponse.json(
      {
        seasonName: activeSeason.name,
        activeDomestic,
        activeEuropean,
        selectedRound,
        espnAlert,
        scoringRules,
        manualSyncCooldownSeconds,
        serverNowUtc: nowUtc.toISOString(),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    return handleRouteError(err, "Não foi possível carregar a jornada atual.");
  }
}
