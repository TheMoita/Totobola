import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  leaguesConfig,
  matches,
  rounds,
  scoringRules,
  seasons,
  syncLogs,
} from "@/db/schema";
import { buildRoundDraw } from "@/lib/domain/round-generator";
import { DEFAULT_SCORING_RULES } from "@/lib/domain/scoring";
import { selectSmartPollingMatches } from "@/lib/domain/smart-polling";
import {
  getDomesticWeekendWindow,
  getEuropeanWeekWindow,
  isRoundLocked,
} from "@/lib/domain/windows";
import { DEFAULT_LEAGUES, type CompetitionCategory } from "@/lib/leagues";
import {
  fetchEspnEventSummaryMatch,
  fetchLeaguesForDates,
  fetchLeaguesForUtcWindow,
  fetchStandingsForLeagues,
  formatEspnDate,
  type NormalizedEspnMatch,
} from "@/lib/providers/espn";
import { processPendingRoundReminders } from "@/lib/notifications/web-push";
import { syncLateEntryAutoClose } from "./late-entry-service";
import { recalculateRoundScores } from "./scoring-service";

const MANUAL_SYNC_COOLDOWN_SECONDS = 120;

const RELEVANT_SYNC_JOBS = [
  "cron-generate-weekend",
  "cron-generate-european",
  "cron-sync-results",
  "manual-sync",
  "admin-sync",
  "admin-generate",
] as const;

export async function ensureActiveSeasonAndDefaults() {
  const db = getDb();

  await db
    .insert(seasons)
    .values({ name: "2026/27", isActive: true })
    .onConflictDoNothing({ target: seasons.name });

  let [activeSeason] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);

  if (!activeSeason) {
    const [firstSeason] = await db.select().from(seasons).limit(1);
    if (firstSeason) {
      await db
        .update(seasons)
        .set({ isActive: true })
        .where(eq(seasons.id, firstSeason.id));
      activeSeason = { ...firstSeason, isActive: true };
    } else {
      throw new Error("Nenhuma época ativa configurada.");
    }
  }

  const [{ value: rulesCount }] = await db
    .select({ value: count() })
    .from(scoringRules);

  if (rulesCount === 0) {
    await db.insert(scoringRules).values({
      points1x2: DEFAULT_SCORING_RULES.points1x2,
      pointsDupla: DEFAULT_SCORING_RULES.pointsDupla,
      pointsExactScore: DEFAULT_SCORING_RULES.pointsExactScore,
      exactMatchOutcomeFallback: DEFAULT_SCORING_RULES.exactMatchOutcomeFallback,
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

  return activeSeason;
}

export async function generateRoundForCategory(
  category: CompetitionCategory,
  options?: {
    referenceUtc?: Date;
    jobName?: string;
  }
): Promise<{
  created: boolean;
  reason?: string;
  roundId?: string;
  roundNumber?: number;
  weekKey: string;
  totalMatches?: number;
  espnFailed?: boolean;
  errors?: string[];
}> {
  const db = getDb();
  const nowUtc = options?.referenceUtc ?? new Date();
  const jobName =
    options?.jobName ??
    (category === "DOMESTIC"
      ? "cron-generate-weekend"
      : "cron-generate-european");

  const activeSeason = await ensureActiveSeasonAndDefaults();
  const window =
    category === "DOMESTIC"
      ? getDomesticWeekendWindow(nowUtc)
      : getEuropeanWeekWindow(nowUtc);

  const [existingRound] = await db
    .select()
    .from(rounds)
    .where(
      and(
        eq(rounds.seasonId, activeSeason.id),
        eq(rounds.category, category),
        eq(rounds.weekKey, window.weekKey)
      )
    )
    .limit(1);

  if (existingRound) {
    return {
      created: false,
      reason: "already_exists",
      roundId: existingRound.id,
      roundNumber: existingRound.roundNumber,
      weekKey: window.weekKey,
    };
  }

  const enabledLeagues = await db
    .select()
    .from(leaguesConfig)
    .where(
      and(
        eq(leaguesConfig.category, category),
        eq(leaguesConfig.isEnabled, true)
      )
    );

  if (enabledLeagues.length === 0) {
    await db.insert(syncLogs).values({
      jobName,
      status: "error",
      details: `Sem ligas ativas para a categoria ${category}.`,
    });
    return {
      created: false,
      reason: "no_enabled_leagues",
      weekKey: window.weekKey,
      errors: ["Sem ligas ativas configuradas."],
    };
  }

  const slugs = enabledLeagues.map((l) => l.slug);
  const [leagueResults, standingsOutcome] = await Promise.all([
    fetchLeaguesForUtcWindow(slugs, window),
    fetchStandingsForLeagues(slugs),
  ]);

  const nowDb = new Date();
  const leagueErrors: string[] = [];
  const allCandidates: NormalizedEspnMatch[] = [];
  let succeededCount = 0;

  for (const res of leagueResults) {
    if (res.ok) {
      succeededCount += 1;
      allCandidates.push(...res.events);
      await db
        .update(leaguesConfig)
        .set({
          lastSyncStatus: "ok",
          lastError: null,
          updatedAt: nowDb,
        })
        .where(eq(leaguesConfig.slug, res.slug));
    } else {
      const errorText = res.errors[0] ?? "Falha ao consultar ESPN.";
      leagueErrors.push(`${res.slug}: ${errorText}`);
      await db
        .update(leaguesConfig)
        .set({
          lastSyncStatus: "error",
          lastError: errorText,
          updatedAt: nowDb,
        })
        .where(eq(leaguesConfig.slug, res.slug));
    }
  }

  if (succeededCount === 0) {
    await db.insert(syncLogs).values({
      jobName,
      status: "error",
      details: `Todas as ligas falharam (${window.weekKey}): ${leagueErrors.slice(0, 3).join(" | ")}`,
    });
    return {
      created: false,
      reason: "espn_unavailable",
      weekKey: window.weekKey,
      espnFailed: true,
      errors: leagueErrors,
    };
  }

  const draw = buildRoundDraw({
    category,
    candidates: allCandidates,
    nowUtc,
    window,
    standingsByLeague: standingsOutcome.standingsByLeague,
  });

  if (!draw.created) {
    const logStatus =
      category === "EUROPEAN" && draw.reason === "no_matches"
        ? "ok"
        : "warning";
    await db.insert(syncLogs).values({
      jobName,
      status: logStatus,
      details: `Jornada ${window.weekKey} não criada (${draw.reason}; elegíveis=${draw.eligibleCount}, mínimo=${draw.minRequired}).`,
    });
    return {
      created: false,
      reason: draw.reason,
      weekKey: window.weekKey,
      errors: leagueErrors,
    };
  }

  const [maxNumRow] = await db
    .select({
      maxNum: sql<number>`coalesce(max(${rounds.roundNumber}), 0)`,
    })
    .from(rounds)
    .where(
      and(eq(rounds.seasonId, activeSeason.id), eq(rounds.category, category))
    );

  const nextRoundNumber = Number(maxNumRow?.maxNum ?? 0) + 1;

  const [insertedRound] = await db
    .insert(rounds)
    .values({
      seasonId: activeSeason.id,
      roundNumber: nextRoundNumber,
      category,
      weekKey: window.weekKey,
      status: isRoundLocked(draw.lockTimeUtc, nowUtc) ? "LOCKED" : "OPEN",
      lockTimeUtc: draw.lockTimeUtc,
    })
    .onConflictDoNothing()
    .returning();

  if (!insertedRound) {
    const [raceRound] = await db
      .select()
      .from(rounds)
      .where(
        and(
          eq(rounds.seasonId, activeSeason.id),
          eq(rounds.category, category),
          eq(rounds.weekKey, window.weekKey)
        )
      )
      .limit(1);

    return {
      created: false,
      reason: "already_exists",
      roundId: raceRound?.id,
      roundNumber: raceRound?.roundNumber,
      weekKey: window.weekKey,
    };
  }

  await db.insert(matches).values(
    draw.matches.map((m) => ({
      roundId: insertedRound.id,
      slotNumber: m.slotNumber,
      isExactScore: m.isExactScore,
      espnEventId: m.espnEventId,
      leagueSlug: m.leagueSlug,
      homeTeam: m.homeTeam,
      awayTeam: m.awayTeam,
      homeTeamId: m.homeTeamId,
      awayTeamId: m.awayTeamId,
      homeLogo: m.homeLogo,
      awayLogo: m.awayLogo,
      kickoffUtc: m.kickoffUtc,
      status: m.status,
      homeScore90: null,
      awayScore90: null,
      manualOverride: false,
    }))
  );

  await db.insert(syncLogs).values({
    jobName,
    status: leagueErrors.length > 0 ? "warning" : "ok",
    details: `Criada jornada ${category} #${nextRoundNumber} (${window.weekKey}) com ${draw.totalMatches} jogos.${leagueErrors.length > 0 ? ` Avisos: ${leagueErrors.join(" | ")}` : ""}`,
  });

  return {
    created: true,
    roundId: insertedRound.id,
    roundNumber: nextRoundNumber,
    weekKey: window.weekKey,
    totalMatches: draw.totalMatches,
    errors: leagueErrors,
  };
}

export async function syncResultsFromEspn(options?: {
  jobName?: string;
  smartPollingOnly?: boolean;
}): Promise<{
  synced: number;
  skipped: boolean;
  updatedMatches: number;
  affectedRounds: number;
  lockedRounds: number;
  remindersSent: number;
  remindersSkipped: boolean;
  espnFailed: boolean;
  errors: string[];
}> {
  const db = getDb();
  const nowUtc = new Date();
  const jobName = options?.jobName ?? "cron-sync-results";
  const smartPollingOnly = options?.smartPollingOnly ?? false;

  const activeRounds = await db
    .select()
    .from(rounds)
    .where(ne(rounds.status, "FINISHED"));

  if (activeRounds.length === 0) {
    return {
      synced: 0,
      skipped: true,
      updatedMatches: 0,
      affectedRounds: 0,
      lockedRounds: 0,
      remindersSent: 0,
      remindersSkipped: true,
      espnFailed: false,
      errors: [],
    };
  }

  // Step 0: Transition OPEN rounds that have crossed lockTimeUtc
  let lockedRounds = 0;
  for (const round of activeRounds) {
    if (round.status === "OPEN" && isRoundLocked(round.lockTimeUtc, nowUtc)) {
      await db
        .update(rounds)
        .set({ status: "LOCKED" })
        .where(eq(rounds.id, round.id));
      lockedRounds += 1;
    }
  }

  // Step 0.5: Send 2h-before-lock Web Push reminders (non-blocking)
  let remindersSent = 0;
  let remindersSkipped = !smartPollingOnly;
  const reminderErrors: string[] = [];
  if (smartPollingOnly) {
    try {
      const reminderResult = await processPendingRoundReminders(nowUtc);
      remindersSent = reminderResult.remindersSent;
      remindersSkipped = reminderResult.remindersSkipped;
      reminderErrors.push(...reminderResult.errors);
    } catch (remErr) {
      const msg =
        remErr instanceof Error
          ? remErr.message
          : "Erro inesperado ao enviar lembretes push.";
      reminderErrors.push(msg);
      await db
        .insert(syncLogs)
        .values({
          jobName: "cron-push-reminders",
          status: "warning",
          details: msg,
        })
        .catch(() => undefined);
    }
  }

  const activeRoundIds = activeRounds.map((r) => r.id);
  const candidateMatches = await db
    .select()
    .from(matches)
    .where(
      and(
        inArray(matches.roundId, activeRoundIds),
        smartPollingOnly
          ? inArray(matches.status, ["SCHEDULED", "IN_PROGRESS"])
          : ne(matches.status, "FINISHED"),
        eq(matches.manualOverride, false)
      )
    );

  const matchesToSync = smartPollingOnly
    ? selectSmartPollingMatches(candidateMatches, nowUtc)
    : candidateMatches.filter(
        (m) => m.kickoffUtc.getTime() <= nowUtc.getTime() + 15 * 60_000
      );

  if (matchesToSync.length === 0) {
    if (!smartPollingOnly) {
      await db.insert(syncLogs).values({
        jobName,
        status: "ok",
        details: "Sincronização executada: nenhum jogo iniciado elegível para atualizar.",
      });
    }
    return {
      synced: 0,
      skipped: true,
      updatedMatches: 0,
      affectedRounds: 0,
      lockedRounds,
      remindersSent,
      remindersSkipped,
      espnFailed: false,
      errors: reminderErrors,
    };
  }

  // Group dates by league_slug so we only query required endpoints
  const datesBySlug = new Map<string, Set<string>>();
  for (const match of matchesToSync) {
    const set = datesBySlug.get(match.leagueSlug) ?? new Set<string>();
    set.add(formatEspnDate(match.kickoffUtc));
    // Guard against ET midnight boundary for early-morning UTC kickoffs
    if (match.kickoffUtc.getUTCHours() < 6) {
      const prevDay = new Date(match.kickoffUtc.getTime() - 24 * 3600_000);
      set.add(formatEspnDate(prevDay));
    }
    datesBySlug.set(match.leagueSlug, set);
  }

  const leagueFetches = await Promise.all(
    Array.from(datesBySlug.entries()).map(([slug, dateSet]) =>
      fetchLeaguesForDates([slug], Array.from(dateSet))
    )
  );

  const espnByEventId = new Map<string, NormalizedEspnMatch>();
  const errors: string[] = [];
  let succeededSources = 0;

  for (const [res] of leagueFetches) {
    if (!res) continue;
    if (res.ok) {
      succeededSources += 1;
      for (const ev of res.events) {
        espnByEventId.set(ev.espnEventId, ev);
      }
      await db
        .update(leaguesConfig)
        .set({
          lastSyncStatus: "ok",
          lastError: null,
          updatedAt: nowUtc,
        })
        .where(eq(leaguesConfig.slug, res.slug));
    } else {
      const errMsg = res.errors[0] ?? "Falha ao consultar ESPN.";
      errors.push(`${res.slug}: ${errMsg}`);
      await db
        .update(leaguesConfig)
        .set({
          lastSyncStatus: "error",
          lastError: errMsg,
          updatedAt: nowUtc,
        })
        .where(eq(leaguesConfig.slug, res.slug));
    }
  }

  // Fallback por /summary para jogos iniciados que não surgiram no /scoreboard?dates=...
  const missingMatches = matchesToSync.filter(
    (m) => !espnByEventId.has(m.espnEventId)
  );
  if (missingMatches.length > 0) {
    const summaryFetches = await Promise.allSettled(
      missingMatches.map((m) =>
        fetchEspnEventSummaryMatch(m.leagueSlug, m.espnEventId)
      )
    );
    for (let i = 0; i < summaryFetches.length; i += 1) {
      const outcome = summaryFetches[i];
      const missingMatch = missingMatches[i];
      if (outcome.status === "fulfilled" && outcome.value.ok && outcome.value.match) {
        succeededSources += 1;
        espnByEventId.set(missingMatch.espnEventId, outcome.value.match);
      }
    }
  }

  let updatedMatches = 0;
  const affectedRoundIds = new Set<string>();

  for (const dbMatch of matchesToSync) {
    const espnMatch = espnByEventId.get(dbMatch.espnEventId);
    if (!espnMatch) continue;

    const changed =
      espnMatch.status !== dbMatch.status ||
      espnMatch.homeScore90 !== dbMatch.homeScore90 ||
      espnMatch.awayScore90 !== dbMatch.awayScore90;

    if (changed) {
      await db
        .update(matches)
        .set({
          status: espnMatch.status,
          homeScore90: espnMatch.homeScore90,
          awayScore90: espnMatch.awayScore90,
        })
        .where(eq(matches.id, dbMatch.id));
      updatedMatches += 1;
      affectedRoundIds.add(dbMatch.roundId);
    }
  }

  for (const roundId of affectedRoundIds) {
    await recalculateRoundScores(roundId);
  }

  for (const round of activeRounds) {
    if (!round.lateEntryOpen) continue;
    const latestRoundMatches = await db
      .select()
      .from(matches)
      .where(eq(matches.roundId, round.id));
    await syncLateEntryAutoClose(round, latestRoundMatches, nowUtc);
  }

  const espnFailed = succeededSources === 0 && errors.length > 0;
  const logStatus = espnFailed
    ? "error"
    : errors.length > 0
      ? "warning"
      : "ok";

  await db.insert(syncLogs).values({
    jobName,
    status: logStatus,
    details: `Consultados ${matchesToSync.length} jogos em ${datesBySlug.size} liga(s); atualizados ${updatedMatches} jogo(s) em ${affectedRoundIds.size} jornada(s).${errors.length > 0 ? ` Erros: ${errors.join(" | ")}` : ""}`,
  });

  return {
    synced: matchesToSync.length,
    skipped: false,
    updatedMatches,
    affectedRounds: affectedRoundIds.size,
    lockedRounds,
    remindersSent,
    remindersSkipped,
    espnFailed,
    errors: [...errors, ...reminderErrors],
  };
}

export async function getLatestEspnAlert(): Promise<{
  hasError: boolean;
  message: string | null;
  details: string | null;
  createdAt: string | null;
}> {
  const db = getDb();
  const [latest] = await db
    .select()
    .from(syncLogs)
    .where(inArray(syncLogs.jobName, [...RELEVANT_SYNC_JOBS]))
    .orderBy(desc(syncLogs.createdAt))
    .limit(1);

  if (!latest || latest.status !== "error") {
    return {
      hasError: false,
      message: null,
      details: null,
      createdAt: null,
    };
  }

  return {
    hasError: true,
    message:
      "Não foi possível sincronizar automaticamente com a ESPN. O administrador pode atualizar manualmente.",
    details: latest.details,
    createdAt: latest.createdAt.toISOString(),
  };
}

export async function getManualSyncCooldownRemainingSeconds(): Promise<number> {
  const db = getDb();
  const [latestManual] = await db
    .select()
    .from(syncLogs)
    .where(eq(syncLogs.jobName, "manual-sync"))
    .orderBy(desc(syncLogs.createdAt))
    .limit(1);

  if (!latestManual) return 0;

  const elapsedSeconds = Math.floor(
    (Date.now() - latestManual.createdAt.getTime()) / 1000
  );
  const remaining = MANUAL_SYNC_COOLDOWN_SECONDS - elapsedSeconds;
  return remaining > 0 ? remaining : 0;
}
