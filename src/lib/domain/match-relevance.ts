import type { CompetitionCategory } from "@/lib/leagues";
import {
  normalizeClubName,
  type LeagueStandingsLookup,
  type TeamStanding,
} from "@/lib/providers/espn";

export const MIN_GAMES_FOR_STANDINGS = 3;

export const DOMESTIC_LEAGUE_WEIGHTS: Record<string, number> = {
  "por.1": 22,
  "eng.1": 20,
  "esp.1": 19,
  "ita.1": 18,
  "ger.1": 18,
  "fra.1": 13,
  "ned.1": 11,
  "bel.1": 10,
};

export const EUROPEAN_LEAGUE_WEIGHTS: Record<string, number> = {
  "uefa.champions": 30,
  "uefa.europa": 20,
  "uefa.europa.conf": 12,
};

export const DOMESTIC_LEAGUE_CAPS: Record<string, number> = {
  "por.1": 3,
  "eng.1": 3,
  "esp.1": 3,
  "ita.1": 2,
  "ger.1": 2,
  "fra.1": 2,
  "ned.1": 2,
  "bel.1": 2,
};

export const EUROPEAN_LEAGUE_CAPS: Record<string, number> = {
  "uefa.champions": 6,
  "uefa.europa": 5,
  "uefa.europa.conf": 5,
};

export const BIG_CLUBS_BY_LEAGUE: Record<string, readonly string[]> = {
  "por.1": [
    "benfica",
    "sl benfica",
    "sporting",
    "sporting cp",
    "sporting lisbon",
    "porto",
    "fc porto",
    "braga",
    "sc braga",
    "vitoria sc",
    "vitoria guimaraes",
  ],
  "eng.1": [
    "arsenal",
    "liverpool",
    "manchester city",
    "man city",
    "manchester united",
    "man united",
    "man utd",
    "chelsea",
    "tottenham",
    "tottenham hotspur",
    "aston villa",
    "newcastle",
    "newcastle united",
  ],
  "esp.1": [
    "real madrid",
    "barcelona",
    "fc barcelona",
    "atletico madrid",
    "atletico",
    "athletic club",
    "athletic bilbao",
    "real sociedad",
    "villarreal",
    "sevilla",
  ],
  "ita.1": [
    "inter",
    "internazionale",
    "inter milan",
    "ac milan",
    "milan",
    "juventus",
    "napoli",
    "as roma",
    "roma",
    "lazio",
    "atalanta",
  ],
  "ger.1": [
    "bayern munich",
    "bayern",
    "borussia dortmund",
    "dortmund",
    "bayer leverkusen",
    "leverkusen",
    "rb leipzig",
    "eintracht frankfurt",
    "vfb stuttgart",
    "stuttgart",
  ],
  "fra.1": [
    "psg",
    "paris saint germain",
    "marseille",
    "olympique marseille",
    "monaco",
    "as monaco",
    "lyon",
    "olympique lyonnais",
    "lille",
  ],
  "ned.1": [
    "psv",
    "psv eindhoven",
    "ajax",
    "feyenoord",
    "az",
    "az alkmaar",
    "fc twente",
    "twente",
  ],
  "bel.1": [
    "club brugge",
    "brugge",
    "anderlecht",
    "rsc anderlecht",
    "union sg",
    "royale union sg",
    "genk",
    "krc genk",
    "gent",
    "antwerp",
  ],
};

const ALL_BIG_CLUBS = new Set(
  Object.values(BIG_CLUBS_BY_LEAGUE).flat()
);

export interface RelevanceCandidate {
  espnEventId: string;
  leagueSlug: string;
  homeTeamId?: string | null;
  awayTeamId?: string | null;
  homeTeam: string;
  awayTeam: string;
  kickoffUtc: Date;
}

export interface MatchRelevanceBreakdown {
  totalScore: number;
  leagueWeight: number;
  positionScore: number;
  topClashBonus: number;
  balanceBonus: number;
  bigClubBonus: number;
  usedStandings: boolean;
  homeRank: number | null;
  awayRank: number | null;
}

export type ScoredMatch<T extends RelevanceCandidate> = T & {
  relevanceScore: number;
  homeRank: number | null;
  awayRank: number | null;
  breakdown: MatchRelevanceBreakdown;
};

export function isBigClub(teamName: string, leagueSlug: string): boolean {
  const norm = normalizeClubName(teamName);
  if (!norm) return false;
  if (leagueSlug.startsWith("uefa.")) {
    return ALL_BIG_CLUBS.has(norm);
  }
  const leagueClubs = BIG_CLUBS_BY_LEAGUE[leagueSlug];
  if (!leagueClubs) return ALL_BIG_CLUBS.has(norm);
  return leagueClubs.includes(norm);
}

export function lookupTeamStanding(
  standingsByLeague: Record<string, LeagueStandingsLookup> | undefined,
  leagueSlug: string,
  teamId: string | null | undefined,
  teamName: string
): TeamStanding | null {
  if (!standingsByLeague) return null;
  const leagueLookup = standingsByLeague[leagueSlug];
  if (!leagueLookup) return null;

  if (teamId && leagueLookup.byTeamId[teamId]) {
    return leagueLookup.byTeamId[teamId];
  }

  const norm = normalizeClubName(teamName);
  if (norm && leagueLookup.byNormalizedName[norm]) {
    return leagueLookup.byNormalizedName[norm];
  }

  return null;
}

function getLeagueWeight(
  leagueSlug: string,
  category: CompetitionCategory
): number {
  if (category === "EUROPEAN") {
    return EUROPEAN_LEAGUE_WEIGHTS[leagueSlug] ?? 10;
  }
  return DOMESTIC_LEAGUE_WEIGHTS[leagueSlug] ?? 8;
}

function getLeagueCap(
  leagueSlug: string,
  category: CompetitionCategory,
  customCaps?: Record<string, number>
): number {
  if (customCaps && typeof customCaps[leagueSlug] === "number") {
    return customCaps[leagueSlug];
  }
  if (category === "EUROPEAN") {
    return EUROPEAN_LEAGUE_CAPS[leagueSlug] ?? 5;
  }
  return DOMESTIC_LEAGUE_CAPS[leagueSlug] ?? 2;
}

function computeRankStrength(rank: number, totalTeams: number): number {
  const denom = Math.max(1, totalTeams - 1);
  const clamped = Math.max(1, Math.min(totalTeams, rank));
  return (totalTeams - clamped) / denom;
}

/**
 * Computes a deterministic relevance score for a match using:
 * 1) League weight (Portugal & Top 5 > secondary; UCL > UEL > UECL)
 * 2) Standings factor when both teams have >= 3 games played (combined position,
 *    Top 6/8 clash bonus, and rank balance bonus)
 * 3) Big-club safety net bonus (classics & derbies remain prioritized early in season
 *    or when /standings is temporarily unavailable)
 */
export function scoreMatchRelevance(
  match: RelevanceCandidate,
  category: CompetitionCategory,
  standingsByLeague?: Record<string, LeagueStandingsLookup>
): MatchRelevanceBreakdown {
  const leagueWeight = getLeagueWeight(match.leagueSlug, category);

  const homeStanding = lookupTeamStanding(
    standingsByLeague,
    match.leagueSlug,
    match.homeTeamId,
    match.homeTeam
  );
  const awayStanding = lookupTeamStanding(
    standingsByLeague,
    match.leagueSlug,
    match.awayTeamId,
    match.awayTeam
  );

  const canUseStandings =
    homeStanding !== null &&
    awayStanding !== null &&
    homeStanding.gamesPlayed >= MIN_GAMES_FOR_STANDINGS &&
    awayStanding.gamesPlayed >= MIN_GAMES_FOR_STANDINGS;

  let positionScore = 0;
  let topClashBonus = 0;
  let balanceBonus = 0;

  if (canUseStandings && homeStanding && awayStanding) {
    const totalTeams = Math.max(
      homeStanding.totalTeams,
      awayStanding.totalTeams,
      2
    );
    const homeStrength = computeRankStrength(homeStanding.rank, totalTeams);
    const awayStrength = computeRankStrength(awayStanding.rank, totalTeams);
    const avgStrength = (homeStrength + awayStrength) / 2;

    positionScore = avgStrength * 40;

    const topCutoff = category === "EUROPEAN" ? 8 : 6;
    const halfTable = Math.ceil(totalTeams / 2);

    if (homeStanding.rank <= topCutoff && awayStanding.rank <= topCutoff) {
      topClashBonus = 22;
    } else if (
      (homeStanding.rank <= 3 && awayStanding.rank <= halfTable) ||
      (awayStanding.rank <= 3 && homeStanding.rank <= halfTable)
    ) {
      topClashBonus = 6;
    }

    const rankDiff = Math.abs(homeStanding.rank - awayStanding.rank);
    if (rankDiff <= 4) {
      balanceBonus = avgStrength >= 0.35 ? 10 : 4;
    }
  }

  const homeBig = isBigClub(match.homeTeam, match.leagueSlug);
  const awayBig = isBigClub(match.awayTeam, match.leagueSlug);
  const bigClubBonus =
    homeBig && awayBig ? 16 : homeBig || awayBig ? 6 : 0;

  const totalScore =
    Math.round(
      (leagueWeight +
        positionScore +
        topClashBonus +
        balanceBonus +
        bigClubBonus) *
        100
    ) / 100;

  return {
    totalScore,
    leagueWeight,
    positionScore: Math.round(positionScore * 100) / 100,
    topClashBonus,
    balanceBonus,
    bigClubBonus,
    usedStandings: canUseStandings,
    homeRank: homeStanding?.rank ?? null,
    awayRank: awayStanding?.rank ?? null,
  };
}

function weightedPickWithoutReplacement<T extends { relevanceScore: number }>(
  pool: T[],
  count: number,
  rng: () => number
): T[] {
  const remaining = [...pool];
  const picked: T[] = [];

  while (picked.length < count && remaining.length > 0) {
    const totalWeight = remaining.reduce(
      (sum, item) => sum + Math.max(1, item.relevanceScore),
      0
    );
    let threshold = rng() * totalWeight;
    let chosenIdx = remaining.length - 1;

    for (let i = 0; i < remaining.length; i += 1) {
      threshold -= Math.max(1, remaining[i].relevanceScore);
      if (threshold <= 0) {
        chosenIdx = i;
        break;
      }
    }

    const [chosen] = remaining.splice(chosenIdx, 1);
    if (chosen) {
      picked.push(chosen);
    }
  }

  return picked;
}

/**
 * Selects matches by relevance with controlled variety:
 * - Picks the top `coreCount` (default 12) matches respecting per-league caps.
 * - Draws the remaining slots (default 3) via weighted random sampling from the
 *   next capped tier so Totobola keeps unpredictability without bottom-table filler.
 * - Relaxes league caps only if total eligible matches across leagues cannot fill `targetMatches`.
 * - Picks the single highest-relevance match as the exact-score marquee fixture.
 */
export function selectMatchesByRelevance<T extends RelevanceCandidate>(params: {
  category: CompetitionCategory;
  eligible: T[];
  standingsByLeague?: Record<string, LeagueStandingsLookup>;
  targetMatches?: number;
  coreCount?: number;
  leagueCaps?: Record<string, number>;
  rng?: () => number;
}): {
  selected: Array<ScoredMatch<T>>;
  exactScoreMatch: ScoredMatch<T>;
} {
  const {
    category,
    eligible,
    standingsByLeague,
    targetMatches = 15,
    coreCount = 12,
    leagueCaps,
    rng = Math.random,
  } = params;

  const scored: Array<ScoredMatch<T>> = eligible
    .map((match) => {
      const breakdown = scoreMatchRelevance(match, category, standingsByLeague);
      return {
        ...match,
        relevanceScore: breakdown.totalScore,
        homeRank: breakdown.homeRank,
        awayRank: breakdown.awayRank,
        breakdown,
      };
    })
    .sort((a, b) => {
      const scoreDiff = b.relevanceScore - a.relevanceScore;
      if (scoreDiff !== 0) return scoreDiff;
      const timeDiff = a.kickoffUtc.getTime() - b.kickoffUtc.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.espnEventId.localeCompare(b.espnEventId);
    });

  let selected: Array<ScoredMatch<T>>;

  if (scored.length <= targetMatches) {
    selected = scored;
  } else {
    selected = [];
    const selectedIds = new Set<string>();
    const countsByLeague = new Map<string, number>();

    const canTakeUnderCap = (m: ScoredMatch<T>) => {
      const used = countsByLeague.get(m.leagueSlug) ?? 0;
      const cap = getLeagueCap(m.leagueSlug, category, leagueCaps);
      return used < cap;
    };

    const take = (m: ScoredMatch<T>) => {
      selected.push(m);
      selectedIds.add(m.espnEventId);
      countsByLeague.set(
        m.leagueSlug,
        (countsByLeague.get(m.leagueSlug) ?? 0) + 1
      );
    };

    // Pass 1: Top coreCount matches respecting league caps
    const effectiveCore = Math.min(coreCount, targetMatches);
    for (const candidate of scored) {
      if (selected.length >= effectiveCore) break;
      if (canTakeUnderCap(candidate)) {
        take(candidate);
      }
    }

    // Pass 2: Weighted variety picks for remaining slots from next relevant capped candidates
    const wildcardNeeded = targetMatches - selected.length;
    if (wildcardNeeded > 0) {
      const cappedPool = scored
        .filter((m) => !selectedIds.has(m.espnEventId) && canTakeUnderCap(m))
        .slice(0, Math.max(wildcardNeeded * 4, 12));

      while (selected.length < targetMatches && cappedPool.length > 0) {
        const eligibleNow = cappedPool.filter(
          (m) => !selectedIds.has(m.espnEventId) && canTakeUnderCap(m)
        );
        if (eligibleNow.length === 0) break;

        const [picked] = weightedPickWithoutReplacement(eligibleNow, 1, rng);
        if (!picked) break;
        take(picked);
      }
    }

    // Pass 3: Relax caps only if there aren't enough capped games across leagues to reach targetMatches
    if (selected.length < targetMatches) {
      for (const candidate of scored) {
        if (selected.length >= targetMatches) break;
        if (!selectedIds.has(candidate.espnEventId)) {
          take(candidate);
        }
      }
    }
  }

  // Exact-score slot is always the highest-relevance match in the drawn round
  const exactScoreMatch = [...selected].sort((a, b) => {
    const scoreDiff = b.relevanceScore - a.relevanceScore;
    if (scoreDiff !== 0) return scoreDiff;
    const timeDiff = b.kickoffUtc.getTime() - a.kickoffUtc.getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.espnEventId.localeCompare(b.espnEventId);
  })[0];

  return { selected, exactScoreMatch };
}
