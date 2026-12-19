import type { CompetitionCategory } from "@/lib/leagues";
import type { ScoringRulesConfig, StandingRow } from "@/lib/domain/scoring";
import type { SerializedRoundPayload } from "@/lib/services/privacy";

export interface EspnAlertState {
  hasError: boolean;
  message: string | null;
  details: string | null;
  createdAt: string | null;
}

export interface ActiveRoundsApiResponse {
  seasonName: string;
  activeDomestic: SerializedRoundPayload | null;
  activeEuropean: SerializedRoundPayload | null;
  selectedRound: SerializedRoundPayload | null;
  espnAlert: EspnAlertState;
  scoringRules: ScoringRulesConfig;
  manualSyncCooldownSeconds: number;
  serverNowUtc: string;
}

export interface StandingsHistoryRound {
  id: string;
  roundNumber: number;
  category: CompetitionCategory;
  weekKey: string;
  status: "OPEN" | "LOCKED" | "FINISHED";
  isLocked: boolean;
  lockTimeUtc: string;
  totalMatches: number;
  finishedCount: number;
  scores: Array<{
    userId: string;
    displayName: string;
    avatarColor: string;
    totalPoints: number;
    hits1x2: number;
    exactHits: number;
  }>;
}

export interface StandingsApiResponse {
  seasonName: string;
  standings: {
    DOMESTIC: StandingRow[];
    EUROPEAN: StandingRow[];
    OVERALL: StandingRow[];
  };
  history: StandingsHistoryRound[];
}

export interface AdminLeagueRow {
  slug: string;
  name: string;
  category: CompetitionCategory;
  isEnabled: boolean;
  lastSyncStatus: string | null;
  lastError: string | null;
  updatedAt: string;
}

export interface AdminSyncLogRow {
  id: string;
  jobName: string;
  status: string;
  details: string | null;
  createdAt: string;
}

export interface AdminRoundMatch {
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
  kickoffUtc: string;
  status: "SCHEDULED" | "IN_PROGRESS" | "FINISHED" | "POSTPONED" | "CANCELED";
  homeScore90: number | null;
  awayScore90: number | null;
  manualOverride: boolean;
}

export interface AdminRoundRow {
  id: string;
  roundNumber: number;
  category: CompetitionCategory;
  weekKey: string;
  status: "OPEN" | "LOCKED" | "FINISHED";
  lateEntryOpen: boolean;
  lateEntryActive: boolean;
  bettableMatchesCount: number;
  missingUsers: string[];
  lockTimeUtc: string;
  createdAt: string;
  predictionsCount: number;
  matches: AdminRoundMatch[];
}

export interface AdminOverviewApiResponse {
  leagues: AdminLeagueRow[];
  syncLogs: AdminSyncLogRow[];
  rounds: AdminRoundRow[];
  scoringRules: ScoringRulesConfig;
}
