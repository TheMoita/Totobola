import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { matchPreviewCache, matches, teamMatchStats } from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import {
  buildMatchStatsFromDbRows,
  extractHeadToHead,
  extractSummaryMeta,
  getCompetitionDisplayName,
  type H2HSummary,
  type TeamStandingSnapshot,
} from "@/lib/match-stats";
import { CURRENT_STATS_SEASON } from "@/lib/stats-competitions";

export const dynamic = "force-dynamic";

const ESPN_SITE_BASE_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const ESPN_SUMMARY_TIMEOUT_MS = 5000;
const PREVIEW_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const ESPN_HEADERS = {
  Accept: "application/json",
  "User-Agent": "TotobolaDosAmigos/1.0",
} as const;

const uuidSchema = z.string().uuid();

async function fetchEspnSummary(
  leagueSlug: string,
  espnEventId: string
): Promise<unknown> {
  const url = `${ESPN_SITE_BASE_URL}/${encodeURIComponent(leagueSlug)}/summary?event=${encodeURIComponent(espnEventId)}`;
  const res = await fetch(url, {
    method: "GET",
    headers: ESPN_HEADERS,
    signal: AbortSignal.timeout(ESPN_SUMMARY_TIMEOUT_MS),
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

    let homeTeamId = match.homeTeamId;
    let awayTeamId = match.awayTeamId;
    const hasBothTeamIds = Boolean(homeTeamId && awayTeamId);

    // 1. Check 6h preview cache (H2H + current standings) in Neon
    const [cachedPreview] = await db
      .select()
      .from(matchPreviewCache)
      .where(eq(matchPreviewCache.espnEventId, match.espnEventId))
      .limit(1);

    const cacheFresh =
      Boolean(cachedPreview) &&
      Date.now() - cachedPreview.updatedAt.getTime() < PREVIEW_CACHE_TTL_MS;

    let h2h: H2HSummary = {
      totalMatches: 0,
      homeTeamWins: 0,
      draws: 0,
      awayTeamWins: 0,
      matches: [],
    };
    let standingsMap = new Map<string, TeamStandingSnapshot>();

    if (cacheFresh && hasBothTeamIds && cachedPreview) {
      h2h = (cachedPreview.h2hJson as H2HSummary) ?? h2h;
      const storedStandings =
        (cachedPreview.standingsJson as Record<string, TeamStandingSnapshot>) ??
        {};
      standingsMap = new Map(Object.entries(storedStandings));
    } else if (!match.espnEventId.startsWith("manual-")) {
      try {
        const rawSummary = await fetchEspnSummary(
          match.leagueSlug,
          match.espnEventId
        );
        const meta = extractSummaryMeta(rawSummary);

        if (!homeTeamId && meta.homeTeamId) homeTeamId = meta.homeTeamId;
        if (!awayTeamId && meta.awayTeamId) awayTeamId = meta.awayTeamId;

        if (!hasBothTeamIds && homeTeamId && awayTeamId) {
          await db
            .update(matches)
            .set({ homeTeamId, awayTeamId })
            .where(eq(matches.id, match.id));
        }

        h2h = extractHeadToHead(
          rawSummary,
          homeTeamId,
          awayTeamId,
          match.espnEventId,
          match.homeTeam,
          match.awayTeam
        );
        standingsMap = meta.standingsByTeamId;

        const standingsObj = Object.fromEntries(standingsMap.entries());
        await db
          .insert(matchPreviewCache)
          .values({
            espnEventId: match.espnEventId,
            h2hJson: h2h,
            standingsJson: standingsObj,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: matchPreviewCache.espnEventId,
            set: {
              h2hJson: h2h,
              standingsJson: standingsObj,
              updatedAt: new Date(),
            },
          });
      } catch {
        // Fallback silently to stale cache (if any) without blocking team_match_stats
        if (cachedPreview) {
          h2h = (cachedPreview.h2hJson as H2HSummary) ?? h2h;
          const storedStandings =
            (cachedPreview.standingsJson as Record<
              string,
              TeamStandingSnapshot
            >) ?? {};
          standingsMap = new Map(Object.entries(storedStandings));
        }
      }
    }

    // 2. Fetch both teams' 2026/27 match stats from Neon in one indexed query
    const teamIds = [homeTeamId, awayTeamId].filter(
      (tid): tid is string => Boolean(tid)
    );

    const dbRows =
      teamIds.length > 0
        ? await db
            .select()
            .from(teamMatchStats)
            .where(
              and(
                eq(teamMatchStats.season, CURRENT_STATS_SEASON),
                inArray(teamMatchStats.teamId, teamIds)
              )
            )
        : [];

    const homeOverallRows = homeTeamId
      ? dbRows.filter((r) => r.teamId === homeTeamId)
      : [];
    const awayOverallRows = awayTeamId
      ? dbRows.filter((r) => r.teamId === awayTeamId)
      : [];

    const leagueName = getCompetitionDisplayName(match.leagueSlug);

    const payload = buildMatchStatsFromDbRows({
      matchId: match.id,
      espnEventId: match.espnEventId,
      leagueSlug: match.leagueSlug,
      leagueName,
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      homeTeamId,
      awayTeamId,
      homeOverallRows,
      awayOverallRows,
      homeStanding: homeTeamId ? (standingsMap.get(homeTeamId) ?? null) : null,
      awayStanding: awayTeamId ? (standingsMap.get(awayTeamId) ?? null) : null,
      h2h,
    });

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    return handleRouteError(err, "Erro ao carregar estatísticas do jogo.");
  }
}
