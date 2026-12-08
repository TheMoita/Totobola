import type { CompetitionCategory } from "@/lib/leagues";
import type { LeagueStandingsLookup, MatchStatus } from "@/lib/providers/espn";
import { selectMatchesByRelevance } from "./match-relevance";
import { getMaxDuplasForMatchCount } from "./predictions";
import { computeLockTimeUtc, type RoundWindow } from "./windows";

export interface CandidateMatch {
  espnEventId: string;
  leagueSlug: string;
  homeTeamId?: string | null;
  awayTeamId?: string | null;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUtc: Date;
  status: MatchStatus;
}

export interface DrawnMatch extends CandidateMatch {
  slotNumber: number;
  isExactScore: boolean;
  relevanceScore: number;
  homeRank: number | null;
  awayRank: number | null;
}

export type RoundDrawResult =
  | {
      created: true;
      matches: DrawnMatch[];
      lockTimeUtc: Date;
      maxDuplas: number;
      totalMatches: number;
      count1x2: number;
    }
  | {
      created: false;
      reason: "no_matches" | "insufficient_matches";
      eligibleCount: number;
      minRequired: number;
    };

export const EUROPEAN_COMPETITION_PRIORITY: Record<string, number> = {
  "uefa.champions": 3,
  "uefa.europa": 2,
  "uefa.europa.conf": 1,
};

/**
 * Mulberry32 deterministic PRNG for reproducible tests.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Filters matches to those that are SCHEDULED, haven't started yet (`kickoffUtc > nowUtc`),
 * fall inside `window` (if provided), and deduplicates by `espnEventId`.
 */
export function filterEligibleMatches(
  candidates: CandidateMatch[],
  nowUtc: Date,
  window?: Pick<RoundWindow, "startUtc" | "endUtc">
): CandidateMatch[] {
  const nowMs = nowUtc.getTime();
  const startMs = window ? window.startUtc.getTime() : null;
  const endMs = window ? window.endUtc.getTime() : null;
  const seen = new Set<string>();
  const eligible: CandidateMatch[] = [];

  for (const match of candidates) {
    if (seen.has(match.espnEventId)) continue;
    if (match.status !== "SCHEDULED") continue;

    const kickoffMs = match.kickoffUtc.getTime();
    if (kickoffMs <= nowMs) continue;
    if (startMs !== null && kickoffMs < startMs) continue;
    if (endMs !== null && kickoffMs > endMs) continue;

    seen.add(match.espnEventId);
    eligible.push(match);
  }

  return eligible;
}

/**
 * Selects the exact-score marquee match for EUROPEAN rounds by preferring
 * competition prestige (Champions > Europa > Conference) and latest kickoff.
 */
export function pickEuropeanExactScoreMatch(
  matches: CandidateMatch[]
): CandidateMatch {
  if (matches.length === 0) {
    throw new Error("Lista vazia ao escolher jogo de resultado exato.");
  }

  return [...matches].sort((a, b) => {
    const prioDiff =
      (EUROPEAN_COMPETITION_PRIORITY[b.leagueSlug] ?? 0) -
      (EUROPEAN_COMPETITION_PRIORITY[a.leagueSlug] ?? 0);
    if (prioDiff !== 0) return prioDiff;

    const kickoffDiff = b.kickoffUtc.getTime() - a.kickoffUtc.getTime();
    if (kickoffDiff !== 0) return kickoffDiff;

    return a.espnEventId.localeCompare(b.espnEventId);
  })[0];
}

/**
 * Builds a complete round draw (up to `targetMatches`, defaulting to 15) using
 * match relevance scoring, league caps + weighted wildcard variety, highest-relevance
 * exact-score slot placement, lock time calculation, and dynamic dupla allowance.
 */
export function buildRoundDraw(params: {
  category: CompetitionCategory;
  candidates: CandidateMatch[];
  nowUtc: Date;
  window?: Pick<RoundWindow, "startUtc" | "endUtc">;
  standingsByLeague?: Record<string, LeagueStandingsLookup>;
  leagueCaps?: Record<string, number>;
  targetMatches?: number;
  coreCount?: number;
  minMatches?: number;
  lockMarginMinutes?: number;
  rng?: () => number;
}): RoundDrawResult {
  const {
    category,
    candidates,
    nowUtc,
    window,
    standingsByLeague,
    leagueCaps,
    targetMatches = 15,
    coreCount = 12,
    minMatches = category === "EUROPEAN" ? 1 : 15,
    lockMarginMinutes = 5,
    rng = Math.random,
  } = params;

  const eligible = filterEligibleMatches(candidates, nowUtc, window);

  if (eligible.length === 0) {
    return {
      created: false,
      reason: "no_matches",
      eligibleCount: 0,
      minRequired: minMatches,
    };
  }

  if (eligible.length < minMatches) {
    return {
      created: false,
      reason: "insufficient_matches",
      eligibleCount: eligible.length,
      minRequired: minMatches,
    };
  }

  const { selected, exactScoreMatch } = selectMatchesByRelevance({
    category,
    eligible,
    standingsByLeague,
    targetMatches,
    coreCount,
    leagueCaps,
    rng,
  });

  const remaining1x2 = selected
    .filter((m) => m.espnEventId !== exactScoreMatch.espnEventId)
    .sort((a, b) => {
      const timeDiff = a.kickoffUtc.getTime() - b.kickoffUtc.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.espnEventId.localeCompare(b.espnEventId);
    });

  const drawnMatches: DrawnMatch[] = [
    ...remaining1x2.map((match, index) => ({
      espnEventId: match.espnEventId,
      leagueSlug: match.leagueSlug,
      homeTeamId: match.homeTeamId,
      awayTeamId: match.awayTeamId,
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      homeLogo: match.homeLogo,
      awayLogo: match.awayLogo,
      kickoffUtc: match.kickoffUtc,
      status: match.status,
      slotNumber: index + 1,
      isExactScore: false,
      relevanceScore: match.relevanceScore,
      homeRank: match.homeRank,
      awayRank: match.awayRank,
    })),
    {
      espnEventId: exactScoreMatch.espnEventId,
      leagueSlug: exactScoreMatch.leagueSlug,
      homeTeamId: exactScoreMatch.homeTeamId,
      awayTeamId: exactScoreMatch.awayTeamId,
      homeTeam: exactScoreMatch.homeTeam,
      awayTeam: exactScoreMatch.awayTeam,
      homeLogo: exactScoreMatch.homeLogo,
      awayLogo: exactScoreMatch.awayLogo,
      kickoffUtc: exactScoreMatch.kickoffUtc,
      status: exactScoreMatch.status,
      slotNumber: remaining1x2.length + 1,
      isExactScore: true,
      relevanceScore: exactScoreMatch.relevanceScore,
      homeRank: exactScoreMatch.homeRank,
      awayRank: exactScoreMatch.awayRank,
    },
  ];

  const lockTimeUtc = computeLockTimeUtc(
    drawnMatches.map((m) => m.kickoffUtc),
    lockMarginMinutes
  );

  return {
    created: true,
    matches: drawnMatches,
    lockTimeUtc,
    maxDuplas: getMaxDuplasForMatchCount(drawnMatches.length),
    totalMatches: drawnMatches.length,
    count1x2: remaining1x2.length,
  };
}

/**
 * Checks idempotency by verifying whether a round with `weekKey` already exists.
 */
export function isWeekAlreadyGenerated(
  existingWeekKeys: Iterable<string>,
  weekKey: string
): boolean {
  for (const existing of existingWeekKeys) {
    if (existing === weekKey) {
      return true;
    }
  }
  return false;
}
