/* eslint-disable @typescript-eslint/no-explicit-any */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import { and, eq, isNull, or, sql } from "drizzle-orm";
import { getDb } from "../src/db";
import {
  matches,
  rounds,
  teamMatchStats,
  type NewTeamMatchStatRow,
} from "../src/db/schema";
import {
  extractBoxscoreRowsFromSummary,
  extractSummaryMeta,
} from "../src/lib/match-stats";
import {
  CURRENT_ESPN_SEASON_YEAR,
  CURRENT_STATS_SEASON,
  STATS_COMPETITIONS,
  type StatsCompetitionType,
} from "../src/lib/stats-competitions";

const ESPN_SITE_BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const ESPN_TIMEOUT_MS = 8000;
const HEADERS = {
  Accept: "application/json",
  "User-Agent": "TotobolaStatsSync/1.0",
} as const;

type SyncMode = "incremental" | "backfill";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function parseCliArgs(): { mode: SyncMode; force: boolean } {
  let mode: SyncMode = "incremental";
  let force = false;

  for (const arg of process.argv.slice(2)) {
    if (arg === "--mode=backfill" || arg === "backfill") {
      mode = "backfill";
    } else if (arg === "--mode=incremental" || arg === "incremental") {
      mode = "incremental";
    } else if (arg === "--force") {
      force = true;
    }
  }

  return { mode, force };
}

function formatUtcYyyymmdd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

function toYyyymmdd(isoOrDate: string): string | null {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return null;
  return formatUtcYyyymmdd(d);
}

function parseDetailRangeDays(
  detail: string | undefined,
  fallbackStartIso: string,
  fallbackEndIso: string,
  today: Date,
  todayYyyymmdd: string
): string[] {
  const MONTHS: Record<string, number> = {
    jan: 0,
    feb: 1,
    mar: 2,
    apr: 3,
    may: 4,
    jun: 5,
    jul: 6,
    aug: 7,
    sep: 8,
    oct: 9,
    nov: 10,
    dec: 11,
  };

  const fbStart = new Date(fallbackStartIso);
  const fbEnd = new Date(fallbackEndIso);
  if (Number.isNaN(fbStart.getTime()) || fbStart > today) return [];

  let rangeStart = new Date(
    Date.UTC(fbStart.getUTCFullYear(), fbStart.getUTCMonth(), fbStart.getUTCDate())
  );
  let rangeEnd = Number.isNaN(fbEnd.getTime()) || fbEnd > today ? today : fbEnd;

  if (detail) {
    const clean = detail.trim().toLowerCase();
    const m = /^([a-z]{3})\s+(\d{1,2})(?:\s*-\s*(?:([a-z]{3})\s+)?(\d{1,2}))?/.exec(
      clean
    );
    if (m && MONTHS[m[1]] !== undefined) {
      const m1 = MONTHS[m[1]];
      const d1 = Number(m[2]);
      const m2 = m[3] && MONTHS[m[3]] !== undefined ? MONTHS[m[3]] : m1;
      const d2 = m[4] ? Number(m[4]) : d1;
      const y1 = m1 >= 6 ? CURRENT_ESPN_SEASON_YEAR : CURRENT_ESPN_SEASON_YEAR + 1;
      const y2 = m2 >= 6 ? CURRENT_ESPN_SEASON_YEAR : CURRENT_ESPN_SEASON_YEAR + 1;
      const parsedStart = new Date(Date.UTC(y1, m1, d1));
      const parsedEnd = new Date(Date.UTC(y2, m2, d2));
      if (!Number.isNaN(parsedStart.getTime()) && !Number.isNaN(parsedEnd.getTime())) {
        parsedStart.setUTCDate(parsedStart.getUTCDate() - 1);
        parsedEnd.setUTCDate(parsedEnd.getUTCDate() + 1);
        if (parsedStart > today) return [];
        rangeStart = parsedStart;
        rangeEnd = parsedEnd > today ? today : parsedEnd;
      }
    }
  }

  const days: string[] = [];
  const cursor = new Date(rangeStart);
  while (cursor <= rangeEnd) {
    const dayStr = formatUtcYyyymmdd(cursor);
    if (dayStr <= todayYyyymmdd) days.push(dayStr);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

function extractCalendarDates(
  rawCalendar: unknown,
  today: Date,
  todayYyyymmdd: string
): string[] {
  if (!Array.isArray(rawCalendar) || rawCalendar.length === 0) return [];

  if (typeof rawCalendar[0] === "string") {
    return Array.from(
      new Set(
        rawCalendar
          .map((d) => toYyyymmdd(String(d)))
          .filter((d): d is string => d !== null && d <= todayYyyymmdd)
      )
    )
      .sort()
      .reverse();
  }

  const allDays = new Set<string>();
  for (const calBlock of rawCalendar) {
    const entries = Array.isArray(calBlock?.entries) ? calBlock.entries : [];
    for (const entry of entries) {
      for (const day of parseDetailRangeDays(
        entry?.detail,
        entry?.startDate,
        entry?.endDate,
        today,
        todayYyyymmdd
      )) {
        allDays.add(day);
      }
    }
  }
  return Array.from(allDays).sort().reverse();
}

async function fetchJsonWithRetry(
  url: string,
  retries = 1
): Promise<{ ok: boolean; data: any }> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: HEADERS,
        signal: AbortSignal.timeout(ESPN_TIMEOUT_MS),
      });
      if (res.ok) {
        const data = await res.json();
        return { ok: true, data };
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        return { ok: false, data: null };
      }
    } catch {
      // Transient network/timeout error — retry below
    }
    if (attempt < retries) {
      await sleep(400 * (attempt + 1));
    }
  }
  return { ok: false, data: null };
}

function getIncrementalDates(today: Date): string[] {
  const dates: string[] = [];
  for (let offset = 0; offset < 4; offset++) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - offset);
    dates.push(formatUtcYyyymmdd(d));
  }
  return dates;
}

async function upsertStatRows(
  db: ReturnType<typeof getDb>,
  rows: NewTeamMatchStatRow[]
) {
  const CHUNK_SIZE = 50;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    await db
      .insert(teamMatchStats)
      .values(chunk)
      .onConflictDoUpdate({
        target: [teamMatchStats.espnEventId, teamMatchStats.teamId],
        set: {
          leagueSlug: sql`excluded.league_slug`,
          competitionType: sql`excluded.competition_type`,
          season: sql`excluded.season`,
          matchDate: sql`excluded.match_date`,
          teamName: sql`excluded.team_name`,
          opponentId: sql`excluded.opponent_id`,
          opponentName: sql`excluded.opponent_name`,
          isHome: sql`excluded.is_home`,
          goalsFor: sql`excluded.goals_for`,
          goalsAgainst: sql`excluded.goals_against`,
          result: sql`excluded.result`,
          possessionPct: sql`excluded.possession_pct`,
          totalShots: sql`excluded.total_shots`,
          shotsOnTarget: sql`excluded.shots_on_target`,
          blockedShots: sql`excluded.blocked_shots`,
          shotPct: sql`excluded.shot_pct`,
          corners: sql`excluded.corners`,
          offsides: sql`excluded.offsides`,
          fouls: sql`excluded.fouls`,
          yellowCards: sql`excluded.yellow_cards`,
          redCards: sql`excluded.red_cards`,
          saves: sql`excluded.saves`,
          passPct: sql`excluded.pass_pct`,
          accuratePasses: sql`excluded.accurate_passes`,
          totalPasses: sql`excluded.total_passes`,
          totalTackles: sql`excluded.total_tackles`,
          effectiveTackles: sql`excluded.effective_tackles`,
          penaltyGoals: sql`excluded.penalty_goals`,
          penaltyShots: sql`excluded.penalty_shots`,
        },
      });
  }
}

async function enrichOpenRoundTeamIds(db: ReturnType<typeof getDb>) {
  const openMissing = await db
    .select({
      id: matches.id,
      leagueSlug: matches.leagueSlug,
      espnEventId: matches.espnEventId,
      homeTeamId: matches.homeTeamId,
      awayTeamId: matches.awayTeamId,
    })
    .from(matches)
    .innerJoin(rounds, eq(matches.roundId, rounds.id))
    .where(
      and(
        eq(rounds.status, "OPEN"),
        or(isNull(matches.homeTeamId), isNull(matches.awayTeamId))
      )
    );

  let enrichedCount = 0;
  for (let i = 0; i < openMissing.length; i += 5) {
    const batch = openMissing.slice(i, i + 5);
    await Promise.all(
      batch.map(async (m) => {
        if (m.espnEventId.startsWith("manual-")) return;
        const res = await fetchJsonWithRetry(
          `${ESPN_SITE_BASE}/${encodeURIComponent(m.leagueSlug)}/summary?event=${encodeURIComponent(m.espnEventId)}`
        );
        if (!res.ok || !res.data) return;
        const meta = extractSummaryMeta(res.data);
        if (meta.homeTeamId && meta.awayTeamId) {
          await db
            .update(matches)
            .set({
              homeTeamId: meta.homeTeamId,
              awayTeamId: meta.awayTeamId,
            })
            .where(eq(matches.id, m.id));
          enrichedCount += 1;
        }
      })
    );
    if (i + 5 < openMissing.length) await sleep(150);
  }
  return enrichedCount;
}

async function main() {
  const { mode, force } = parseCliArgs();
  const startedAt = Date.now();
  const db = getDb();
  const today = new Date();
  const todayYyyymmdd = formatUtcYyyymmdd(today);

  console.log(
    `[stats-sync] A iniciar modo="${mode}" force=${force} época=${CURRENT_STATS_SEASON} (${todayYyyymmdd})...`
  );

  // 1. Load existing espn_event_id set for current season so we avoid redundant /summary calls
  const existingRows = force
    ? []
    : await db
        .selectDistinct({ espnEventId: teamMatchStats.espnEventId })
        .from(teamMatchStats)
        .where(eq(teamMatchStats.season, CURRENT_STATS_SEASON));
  const existingEventIds = new Set(existingRows.map((r) => r.espnEventId));
  console.log(
    `[stats-sync] Jogos já existentes na Neon (${CURRENT_STATS_SEASON}): ${existingEventIds.size}`
  );

  // 2. Discover completed matches across all 19 competitions
  const discoveredMatches = new Map<
    string,
    {
      espnEventId: string;
      leagueSlug: string;
      competitionType: StatsCompetitionType;
    }
  >();
  let discoveryErrors = 0;

  for (const comp of STATS_COMPETITIONS) {
    let targetDates: string[];
    if (mode === "incremental") {
      targetDates = getIncrementalDates(today);
    } else {
      const sb = await fetchJsonWithRetry(
        `${ESPN_SITE_BASE}/${encodeURIComponent(comp.slug)}/scoreboard`
      );
      if (!sb.ok || !sb.data) {
        console.warn(`[stats-sync] Falha ao ler scoreboard de ${comp.slug}`);
        discoveryErrors += 1;
        continue;
      }
      targetDates = extractCalendarDates(
        sb.data?.leagues?.[0]?.calendar,
        today,
        todayYyyymmdd
      );
    }

    let compFound = 0;
    for (let i = 0; i < targetDates.length; i += 8) {
      const dateBatch = targetDates.slice(i, i + 8);
      const dayResults = await Promise.all(
        dateBatch.map((d) =>
          fetchJsonWithRetry(
            `${ESPN_SITE_BASE}/${encodeURIComponent(comp.slug)}/scoreboard?dates=${d}`
          )
        )
      );
      for (const dayRes of dayResults) {
        if (!dayRes.ok || !dayRes.data) continue;
        for (const ev of dayRes.data?.events ?? []) {
          const eventId = ev?.id ? String(ev.id) : null;
          if (!eventId) continue;
          const completed =
            ev?.competitions?.[0]?.status?.type?.completed === true ||
            ev?.competitions?.[0]?.status?.type?.state === "post";
          const statusName = String(
            ev?.competitions?.[0]?.status?.type?.name ?? ""
          );
          if (
            !completed ||
            statusName === "STATUS_POSTPONED" ||
            statusName === "STATUS_CANCELED" ||
            statusName === "STATUS_ABANDONED"
          ) {
            continue;
          }
          const seasonYear = ev?.season?.year;
          if (
            typeof seasonYear === "number" &&
            seasonYear !== CURRENT_ESPN_SEASON_YEAR
          ) {
            continue;
          }
          if (!discoveredMatches.has(eventId)) {
            discoveredMatches.set(eventId, {
              espnEventId: eventId,
              leagueSlug: comp.slug,
              competitionType: comp.competitionType,
            });
            compFound += 1;
          }
        }
      }
      if (i + 8 < targetDates.length) await sleep(60);
    }
    console.log(
      `[stats-sync] ${comp.slug} (${comp.competitionType}): ${compFound} jogos concluídos encontrados (${targetDates.length} datas)`
    );
  }

  // 3. Filter out matches already synced unless --force
  const allDiscovered = Array.from(discoveredMatches.values());
  const toFetch = force
    ? allDiscovered
    : allDiscovered.filter((m) => !existingEventIds.has(m.espnEventId));
  const skippedCount = allDiscovered.length - toFetch.length;

  console.log(
    `[stats-sync] Total encontrados: ${allDiscovered.length} | Ignorados (já na BD): ${skippedCount} | Para sincronizar: ${toFetch.length}`
  );

  // 4. Fetch /summary in batches of 5 and upsert into Neon
  let insertedMatches = 0;
  let insertedRows = 0;
  let fetchErrors = 0;
  const pendingRows: NewTeamMatchStatRow[] = [];

  for (let i = 0; i < toFetch.length; i += 5) {
    const batch = toFetch.slice(i, i + 5);
    const batchResults = await Promise.all(
      batch.map(async (item) => {
        const res = await fetchJsonWithRetry(
          `${ESPN_SITE_BASE}/${encodeURIComponent(item.leagueSlug)}/summary?event=${encodeURIComponent(item.espnEventId)}`
        );
        if (!res.ok || !res.data) {
          return { ok: false as const, item, rows: [] as NewTeamMatchStatRow[] };
        }
        const rows = extractBoxscoreRowsFromSummary(res.data, {
          espnEventId: item.espnEventId,
          leagueSlug: item.leagueSlug,
          competitionType: item.competitionType,
          season: CURRENT_STATS_SEASON,
          expectedSeasonYear: CURRENT_ESPN_SEASON_YEAR,
        });
        return { ok: true as const, item, rows: rows ?? [] };
      })
    );

    for (const r of batchResults) {
      if (!r.ok) {
        fetchErrors += 1;
        continue;
      }
      if (r.rows.length > 0) {
        pendingRows.push(...r.rows);
        insertedMatches += 1;
        insertedRows += r.rows.length;
      }
    }

    if (pendingRows.length >= 100) {
      await upsertStatRows(db, pendingRows.splice(0, pendingRows.length));
    }

    if ((i + 5) % 100 === 0 && i + 5 < toFetch.length) {
      console.log(
        `[stats-sync] Progresso: ${Math.min(i + 5, toFetch.length)}/${toFetch.length} jogos processados...`
      );
    }

    if (i + 5 < toFetch.length) await sleep(150);
  }

  if (pendingRows.length > 0) {
    await upsertStatRows(db, pendingRows.splice(0, pendingRows.length));
  }

  // 5. Enrich open-round matches missing home_team_id / away_team_id
  const enrichedOpen = await enrichOpenRoundTeamIds(db);

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `[stats-sync] Concluído em ${elapsedSec}s — novos jogos: ${insertedMatches} (${insertedRows} linhas), ignorados: ${skippedCount}, open-round enriquecidos: ${enrichedOpen}, erros descoberta: ${discoveryErrors}, erros summary: ${fetchErrors}.`
  );
}

main().catch((err) => {
  console.error("[stats-sync] Erro fatal:", err);
  process.exit(1);
});
