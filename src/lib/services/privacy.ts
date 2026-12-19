import { getMaxDuplasForMatchCount } from "@/lib/domain/predictions";
import { isRoundLocked } from "@/lib/domain/windows";
import {
  canUserSubmitLate,
  canUserViewCompare,
  getBettableMatches,
  isLateEntryActive,
} from "@/lib/late-entry";
import { DEFAULT_LEAGUES, type CompetitionCategory } from "@/lib/leagues";
import type { MatchStatus } from "@/lib/providers/espn";

const LEAGUE_NAME_BY_SLUG = new Map(
  DEFAULT_LEAGUES.map((league) => [league.slug, league.name])
);

export interface PrivacyMatchRecord {
  id: string;
  roundId: string;
  slotNumber: number;
  isExactScore: boolean;
  espnEventId: string;
  leagueSlug: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUtc: Date;
  status: MatchStatus;
  homeScore90: number | null;
  awayScore90: number | null;
  manualOverride: boolean;
}

export interface PrivacyUserRecord {
  id: string;
  displayName: string;
  avatarColor: string;
}

export interface PrivacyPredictionRecord {
  id: string;
  roundId: string;
  userId: string;
  submittedAt: Date;
  updatedAt: Date;
  totalPoints: number;
}

export interface PrivacyPredictionItemRecord {
  id: string;
  predictionId: string;
  matchId: string;
  pick1: boolean;
  pickX: boolean;
  pick2: boolean;
  exactHome: number | null;
  exactAway: number | null;
  pointsEarned: number;
}

export interface PrivacyRoundRecord {
  id: string;
  roundNumber: number;
  category: CompetitionCategory;
  weekKey: string;
  status: "OPEN" | "LOCKED" | "FINISHED";
  lateEntryOpen?: boolean;
  lockTimeUtc: Date;
}

export interface SerializedMatch {
  id: string;
  slotNumber: number;
  isExactScore: boolean;
  espnEventId: string;
  leagueSlug: string;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUtc: string;
  status: MatchStatus;
  homeScore90: number | null;
  awayScore90: number | null;
  manualOverride: boolean;
}

export interface SerializedPredictionItem {
  matchId: string;
  pick1: boolean;
  pickX: boolean;
  pick2: boolean;
  exactHome: number | null;
  exactAway: number | null;
  pointsEarned: number;
}

export interface SerializedParticipant {
  userId: string;
  displayName: string;
  avatarColor: string;
  submitted: boolean;
  totalPoints: number | null;
}

export interface SerializedComparisonPrediction {
  userId: string;
  displayName: string;
  avatarColor: string;
  submitted: boolean;
  totalPoints: number;
  items: SerializedPredictionItem[];
}

export interface SerializedRoundPayload {
  id: string;
  roundNumber: number;
  category: CompetitionCategory;
  weekKey: string;
  status: "OPEN" | "LOCKED" | "FINISHED";
  isLocked: boolean;
  lateEntryOpen: boolean;
  lateEntryActive: boolean;
  canSubmitLate: boolean;
  bettableMatchIds: string[];
  compareBlockedReason: "ROUND_OPEN" | "LATE_ENTRY_SUBMIT_REQUIRED" | null;
  lockTimeUtc: string;
  maxDuplas: number;
  hasAnyStartedMatch: boolean;
  matches: SerializedMatch[];
  participants: SerializedParticipant[];
  myPrediction: {
    id: string;
    submittedAt: string;
    updatedAt: string;
    totalPoints: number;
    items: SerializedPredictionItem[];
  } | null;
  comparisonPredictions: SerializedComparisonPrediction[] | null;
}

/**
 * Serializes a round for a specific authenticated user.
 * Enforces strict pre-lock privacy: before `lock_time_utc`, other users'
 * `prediction_items` are NEVER included in the output payload (`comparisonPredictions` is null).
 */
export function serializeRoundForUser(params: {
  round: PrivacyRoundRecord;
  matches: PrivacyMatchRecord[];
  allUsers: PrivacyUserRecord[];
  predictions: PrivacyPredictionRecord[];
  predictionItems: PrivacyPredictionItemRecord[];
  currentUserId: string;
  nowUtc?: Date;
}): SerializedRoundPayload {
  const {
    round,
    matches,
    allUsers,
    predictions,
    predictionItems,
    currentUserId,
    nowUtc = new Date(),
  } = params;

  const isLocked =
    isRoundLocked(round.lockTimeUtc, nowUtc) ||
    round.status === "LOCKED" ||
    round.status === "FINISHED";

  const sortedMatches = [...matches].sort(
    (a, b) => a.slotNumber - b.slotNumber
  );

  const predictionByUserId = new Map(predictions.map((p) => [p.userId, p]));
  const itemsByPredictionId = new Map<string, SerializedPredictionItem[]>();

  for (const item of predictionItems) {
    const list = itemsByPredictionId.get(item.predictionId) ?? [];
    list.push({
      matchId: item.matchId,
      pick1: item.pick1,
      pickX: item.pickX,
      pick2: item.pick2,
      exactHome: item.exactHome,
      exactAway: item.exactAway,
      pointsEarned: item.pointsEarned,
    });
    itemsByPredictionId.set(item.predictionId, list);
  }

  const sortedUsers = [...allUsers].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, "pt-PT")
  );

  const ownPred = predictionByUserId.get(currentUserId);
  const hasSubmittedSlip = Boolean(ownPred);
  const lateEntryOpen = Boolean(round.lateEntryOpen);
  const lateEntryActive = isLateEntryActive(
    { ...round, lateEntryOpen },
    sortedMatches,
    nowUtc
  );
  const canSubmitLate = canUserSubmitLate(
    { ...round, lateEntryOpen },
    sortedMatches,
    hasSubmittedSlip,
    nowUtc
  );
  const canViewCompare = canUserViewCompare(
    { ...round, lateEntryOpen },
    sortedMatches,
    hasSubmittedSlip,
    nowUtc
  );
  const bettableMatchIds = getBettableMatches(sortedMatches, nowUtc).map(
    (m) => m.id
  );
  const compareBlockedReason: "ROUND_OPEN" | "LATE_ENTRY_SUBMIT_REQUIRED" | null =
    !canViewCompare
      ? lateEntryActive && !hasSubmittedSlip
        ? "LATE_ENTRY_SUBMIT_REQUIRED"
        : "ROUND_OPEN"
      : null;

  const participants: SerializedParticipant[] = sortedUsers.map((user) => {
    const pred = predictionByUserId.get(user.id);
    return {
      userId: user.id,
      displayName: user.displayName,
      avatarColor: user.avatarColor,
      submitted: Boolean(pred),
      totalPoints: canViewCompare ? (pred?.totalPoints ?? 0) : null,
    };
  });

  const myPrediction = ownPred
    ? {
        id: ownPred.id,
        submittedAt: ownPred.submittedAt.toISOString(),
        updatedAt: ownPred.updatedAt.toISOString(),
        totalPoints: ownPred.totalPoints,
        items: itemsByPredictionId.get(ownPred.id) ?? [],
      }
    : null;

  const comparisonPredictions: SerializedComparisonPrediction[] | null =
    canViewCompare
      ? sortedUsers.map((user) => {
          const pred = predictionByUserId.get(user.id);
          return {
            userId: user.id,
            displayName: user.displayName,
            avatarColor: user.avatarColor,
            submitted: Boolean(pred),
            totalPoints: pred?.totalPoints ?? 0,
            items: pred ? (itemsByPredictionId.get(pred.id) ?? []) : [],
          };
        })
      : null;

  const nowMs = nowUtc.getTime();
  const hasAnyStartedMatch = sortedMatches.some(
    (m) =>
      m.status === "IN_PROGRESS" ||
      m.status === "FINISHED" ||
      m.kickoffUtc.getTime() <= nowMs
  );

  return {
    id: round.id,
    roundNumber: round.roundNumber,
    category: round.category,
    weekKey: round.weekKey,
    status: isLocked && round.status === "OPEN" ? "LOCKED" : round.status,
    isLocked,
    lateEntryOpen: lateEntryActive ? true : false,
    lateEntryActive,
    canSubmitLate,
    bettableMatchIds,
    compareBlockedReason,
    lockTimeUtc: round.lockTimeUtc.toISOString(),
    maxDuplas: getMaxDuplasForMatchCount(sortedMatches.length),
    hasAnyStartedMatch,
    matches: sortedMatches.map((m) => ({
      id: m.id,
      slotNumber: m.slotNumber,
      isExactScore: m.isExactScore,
      espnEventId: m.espnEventId,
      leagueSlug: m.leagueSlug,
      leagueName: LEAGUE_NAME_BY_SLUG.get(m.leagueSlug) ?? m.leagueSlug,
      homeTeam: m.homeTeam,
      awayTeam: m.awayTeam,
      homeLogo: m.homeLogo,
      awayLogo: m.awayLogo,
      kickoffUtc: m.kickoffUtc.toISOString(),
      status: m.status,
      homeScore90: m.homeScore90,
      awayScore90: m.awayScore90,
      manualOverride: m.manualOverride,
    })),
    participants,
    myPrediction,
    comparisonPredictions,
  };
}
