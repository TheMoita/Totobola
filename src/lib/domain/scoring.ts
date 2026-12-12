import type { CompetitionCategory } from "@/lib/leagues";
import type { MatchStatus } from "@/lib/providers/espn";

export interface ScoringRulesConfig {
  points1x2: number;
  pointsDupla: number;
  pointsExactScore: number;
  exactMatchOutcomeFallback: boolean;
}

export const DEFAULT_SCORING_RULES: ScoringRulesConfig = {
  points1x2: 3,
  pointsDupla: 2,
  pointsExactScore: 5,
  exactMatchOutcomeFallback: true,
};

export interface ScorableMatch {
  id: string;
  isExactScore: boolean;
  status: MatchStatus;
  homeScore90: number | null;
  awayScore90: number | null;
}

export interface ScorablePredictionItem {
  matchId: string;
  pick1: boolean;
  pickX: boolean;
  pick2: boolean;
  exactHome: number | null;
  exactAway: number | null;
}

export interface MatchScoreResult {
  matchId: string;
  pointsEarned: number;
  isHit1x2: boolean;
  isExactHit: boolean;
  isOutcomeFallbackHit: boolean;
  pending: boolean;
}

export interface SlipScoreResult {
  totalPoints: number;
  hits1x2: number;
  exactHits: number;
  fallbackHits: number;
  itemResults: MatchScoreResult[];
}

export interface StandingsUser {
  id: string;
  displayName: string;
  avatarColor: string;
}

export interface StandingsRoundEntry {
  category: CompetitionCategory;
  predictions: Array<{
    userId: string;
    totalPoints: number;
    hits1x2: number;
    exactHits: number;
  }>;
}

export type StandingsFilter = "DOMESTIC" | "EUROPEAN" | "OVERALL";

export interface StandingRow {
  position: number;
  userId: string;
  displayName: string;
  avatarColor: string;
  totalPoints: number;
  hits1x2: number;
  exactHits: number;
  roundsPlayed: number;
}

export function getOutcome1X2(
  homeScore90: number,
  awayScore90: number
): "1" | "X" | "2" {
  if (homeScore90 > awayScore90) return "1";
  if (homeScore90 < awayScore90) return "2";
  return "X";
}

export function scoreMatchPrediction(
  match: ScorableMatch,
  item: ScorablePredictionItem,
  rules: ScoringRulesConfig = DEFAULT_SCORING_RULES
): MatchScoreResult {
  if (
    match.status !== "FINISHED" ||
    match.homeScore90 === null ||
    match.awayScore90 === null
  ) {
    return {
      matchId: match.id,
      pointsEarned: 0,
      isHit1x2: false,
      isExactHit: false,
      isOutcomeFallbackHit: false,
      pending: true,
    };
  }

  const actualOutcome = getOutcome1X2(match.homeScore90, match.awayScore90);

  if (match.isExactScore) {
    if (item.exactHome === null || item.exactAway === null) {
      return {
        matchId: match.id,
        pointsEarned: 0,
        isHit1x2: false,
        isExactHit: false,
        isOutcomeFallbackHit: false,
        pending: false,
      };
    }

    const isExactHit =
      item.exactHome === match.homeScore90 &&
      item.exactAway === match.awayScore90;

    if (isExactHit) {
      return {
        matchId: match.id,
        pointsEarned: rules.pointsExactScore,
        isHit1x2: false,
        isExactHit: true,
        isOutcomeFallbackHit: false,
        pending: false,
      };
    }

    if (rules.exactMatchOutcomeFallback) {
      const predictedOutcome = getOutcome1X2(item.exactHome, item.exactAway);
      if (predictedOutcome === actualOutcome) {
        return {
          matchId: match.id,
          pointsEarned: rules.points1x2,
          isHit1x2: false,
          isExactHit: false,
          isOutcomeFallbackHit: true,
          pending: false,
        };
      }
    }

    return {
      matchId: match.id,
      pointsEarned: 0,
      isHit1x2: false,
      isExactHit: false,
      isOutcomeFallbackHit: false,
      pending: false,
    };
  }

  const isHit1x2 =
    (actualOutcome === "1" && item.pick1) ||
    (actualOutcome === "X" && item.pickX) ||
    (actualOutcome === "2" && item.pick2);

  const selectedPicksCount =
    Number(item.pick1) + Number(item.pickX) + Number(item.pick2);
  const isDupla = selectedPicksCount === 2;

  return {
    matchId: match.id,
    pointsEarned: isHit1x2
      ? isDupla
        ? rules.pointsDupla
        : rules.points1x2
      : 0,
    isHit1x2,
    isExactHit: false,
    isOutcomeFallbackHit: false,
    pending: false,
  };
}

export function scorePredictionSlip(
  matches: ScorableMatch[],
  items: ScorablePredictionItem[],
  rules: ScoringRulesConfig = DEFAULT_SCORING_RULES
): SlipScoreResult {
  const itemByMatchId = new Map(items.map((item) => [item.matchId, item]));
  const itemResults: MatchScoreResult[] = [];

  let totalPoints = 0;
  let hits1x2 = 0;
  let exactHits = 0;
  let fallbackHits = 0;

  for (const match of matches) {
    const item = itemByMatchId.get(match.id);
    if (!item) {
      itemResults.push({
        matchId: match.id,
        pointsEarned: 0,
        isHit1x2: false,
        isExactHit: false,
        isOutcomeFallbackHit: false,
        pending: match.status !== "FINISHED",
      });
      continue;
    }

    const scored = scoreMatchPrediction(match, item, rules);
    itemResults.push(scored);
    totalPoints += scored.pointsEarned;
    if (scored.isHit1x2) hits1x2 += 1;
    if (scored.isExactHit) exactHits += 1;
    if (scored.isOutcomeFallbackHit) fallbackHits += 1;
  }

  return {
    totalPoints,
    hits1x2,
    exactHits,
    fallbackHits,
    itemResults,
  };
}

export function computeStandings(
  users: StandingsUser[],
  roundsData: StandingsRoundEntry[],
  filter: StandingsFilter
): StandingRow[] {
  const statsByUser = new Map<
    string,
    {
      user: StandingsUser;
      totalPoints: number;
      hits1x2: number;
      exactHits: number;
      roundsPlayed: number;
    }
  >();

  for (const user of users) {
    statsByUser.set(user.id, {
      user,
      totalPoints: 0,
      hits1x2: 0,
      exactHits: 0,
      roundsPlayed: 0,
    });
  }

  for (const round of roundsData) {
    if (filter !== "OVERALL" && round.category !== filter) {
      continue;
    }

    for (const pred of round.predictions) {
      const entry = statsByUser.get(pred.userId);
      if (!entry) continue;
      entry.totalPoints += pred.totalPoints;
      entry.hits1x2 += pred.hits1x2;
      entry.exactHits += pred.exactHits;
      entry.roundsPlayed += 1;
    }
  }

  const sorted = Array.from(statsByUser.values()).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.exactHits !== a.exactHits) return b.exactHits - a.exactHits;
    if (b.hits1x2 !== a.hits1x2) return b.hits1x2 - a.hits1x2;
    return a.user.displayName.localeCompare(b.user.displayName, "pt-PT");
  });

  return sorted.map((entry, index) => ({
    position: index + 1,
    userId: entry.user.id,
    displayName: entry.user.displayName,
    avatarColor: entry.user.avatarColor,
    totalPoints: entry.totalPoints,
    hits1x2: entry.hits1x2,
    exactHits: entry.exactHits,
    roundsPlayed: entry.roundsPlayed,
  }));
}
