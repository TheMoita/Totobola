import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { matches } from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { DEFAULT_LEAGUES } from "@/lib/leagues";
import {
  buildMatchStatsPayload,
  extractFallbackMatchesFromLastFive,
  extractHeadToHead,
  extractSummaryMeta,
  extractTeamScheduleMatches,
  type MatchStatsResponse,
  type TeamCompletedMatch,
} from "@/lib/match-stats";

export const dynamic = "force-dynamic";

const ESPN_SITE_BASE_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const ESPN_STATS_TIMEOUT_MS = 5000;
const ESPN_HEADERS = {
  Accept: "application/json",
  "User-Agent": "TotobolaDosAmigos/1.0",
} as const;

const CACHE_TTL_COMPLETE_MS = 20 * 60 * 1000;
const CACHE_TTL_PARTIAL_MS = 2 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;

interface CachedStatsEntry {
  expiresAt: number;
  payload: MatchStatsResponse;
}

const statsCache = new Map<string, CachedStatsEntry>();

const LEAGUE_NAME_BY_SLUG = new Map(
  DEFAULT_LEAGUES.map((league) => [league.slug.toLowerCase(), league.name])
);

const uuidSchema = z.string().uuid();

function getCachedStats(key: string): MatchStatsResponse | null {
  const entry = statsCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    statsCache.delete(key);
    return null;
  }
  return entry.payload;
}

function setCachedStats(key: string, payload: MatchStatsResponse) {
  if (statsCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = statsCache.keys().next().value;
    if (oldestKey) {
      statsCache.delete(oldestKey);
    }
  }
  const ttl = payload.partialData
    ? CACHE_TTL_PARTIAL_MS
    : CACHE_TTL_COMPLETE_MS;
  statsCache.set(key, {
    expiresAt: Date.now() + ttl,
    payload,
  });
}

async function fetchEspnJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    method: "GET",
    headers: ESPN_HEADERS,
    signal: AbortSignal.timeout(ESPN_STATS_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`ESPN HTTP ${res.status}`);
  }
  return res.json();
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireSessionUser();
    const { id } = await context.params;

    const parsedId = uuidSchema.safeParse(id);
    if (!parsedId.success) {
      return NextResponse.json(
        { error: "Identificador de jogo inválido." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [match] = await db
      .select()
      .from(matches)
      .where(eq(matches.id, parsedId.data))
      .limit(1);

    if (!match) {
      return NextResponse.json(
        { error: "Jogo não encontrado." },
        { status: 404 }
      );
    }

    const cacheKey = `${match.leagueSlug.toLowerCase()}:${match.espnEventId}`;
    const cached = getCachedStats(cacheKey);
    if (cached) {
      return NextResponse.json(
        { ...cached, matchId: match.id },
        {
          headers: {
            "Cache-Control": "private, max-age=300",
          },
        }
      );
    }

    let rawSummary: unknown;
    try {
      const summaryUrl = `${ESPN_SITE_BASE_URL}/${encodeURIComponent(match.leagueSlug)}/summary?event=${encodeURIComponent(match.espnEventId)}`;
      rawSummary = await fetchEspnJson(summaryUrl);
    } catch {
      return NextResponse.json(
        {
          error:
            "Não foi possível carregar estatísticas da ESPN neste momento.",
        },
        { status: 502 }
      );
    }

    const { homeTeamId, awayTeamId, seasonYear, standingsByTeamId } =
      extractSummaryMeta(rawSummary);

    const h2h = extractHeadToHead(
      rawSummary,
      homeTeamId,
      awayTeamId,
      match.espnEventId,
      match.homeTeam,
      match.awayTeam
    );

    const [homeScheduleOutcome, awayScheduleOutcome] = await Promise.allSettled([
      homeTeamId
        ? fetchEspnJson(
            `${ESPN_SITE_BASE_URL}/all/teams/${encodeURIComponent(homeTeamId)}/schedule`
          )
        : Promise.reject(new Error("Missing homeTeamId")),
      awayTeamId
        ? fetchEspnJson(
            `${ESPN_SITE_BASE_URL}/all/teams/${encodeURIComponent(awayTeamId)}/schedule`
          )
        : Promise.reject(new Error("Missing awayTeamId")),
    ]);

    let partialData = false;
    let homeOverallMatches: TeamCompletedMatch[] = [];
    let awayOverallMatches: TeamCompletedMatch[] = [];

    if (homeScheduleOutcome.status === "fulfilled" && homeTeamId) {
      homeOverallMatches = extractTeamScheduleMatches(
        homeScheduleOutcome.value,
        homeTeamId,
        seasonYear
      );
    } else {
      partialData = true;
      if (homeTeamId) {
        homeOverallMatches = extractFallbackMatchesFromLastFive(
          rawSummary,
          homeTeamId
        );
      }
    }

    if (awayScheduleOutcome.status === "fulfilled" && awayTeamId) {
      awayOverallMatches = extractTeamScheduleMatches(
        awayScheduleOutcome.value,
        awayTeamId,
        seasonYear
      );
    } else {
      partialData = true;
      if (awayTeamId) {
        awayOverallMatches = extractFallbackMatchesFromLastFive(
          rawSummary,
          awayTeamId
        );
      }
    }

    const leagueName =
      LEAGUE_NAME_BY_SLUG.get(match.leagueSlug.toLowerCase()) ??
      match.leagueSlug;

    const payload = buildMatchStatsPayload({
      matchId: match.id,
      espnEventId: match.espnEventId,
      leagueSlug: match.leagueSlug,
      leagueName,
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      homeTeamId,
      awayTeamId,
      homeOverallMatches,
      awayOverallMatches,
      homeStanding: homeTeamId ? (standingsByTeamId.get(homeTeamId) ?? null) : null,
      awayStanding: awayTeamId ? (standingsByTeamId.get(awayTeamId) ?? null) : null,
      h2h,
      partialData,
    });

    setCachedStats(cacheKey, payload);

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    return handleRouteError(err, "Erro ao carregar estatísticas do jogo.");
  }
}
