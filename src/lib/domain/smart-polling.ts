import type { MatchStatus } from "@/lib/providers/espn";

export const SMART_POLLING_MIN_AGE_MINUTES = 100;
export const SMART_POLLING_MAX_AGE_HOURS = 48;

export interface SmartPollingMatchCandidate {
  status: MatchStatus;
  manualOverride: boolean;
  kickoffUtc: Date;
}

/**
 * Selects matches eligible for Smart Polling:
 * - status is SCHEDULED or IN_PROGRESS (ignores FINISHED, POSTPONED, CANCELED)
 * - manualOverride is false
 * - kickoff_utc + 100 minutes <= nowUtc
 * - kickoff_utc >= nowUtc - 48 hours (prevents endless polling on abandoned/suspended games)
 */
export function selectSmartPollingMatches<T extends SmartPollingMatchCandidate>(
  candidates: T[],
  nowUtc: Date
): T[] {
  const nowMs = nowUtc.getTime();
  const minCutoffMs = nowMs - SMART_POLLING_MIN_AGE_MINUTES * 60_000;
  const maxAgeCutoffMs = nowMs - SMART_POLLING_MAX_AGE_HOURS * 3600_000;

  return candidates.filter((match) => {
    if (match.manualOverride) return false;
    if (match.status !== "SCHEDULED" && match.status !== "IN_PROGRESS") {
      return false;
    }
    const kickoffMs = match.kickoffUtc.getTime();
    return kickoffMs <= minCutoffMs && kickoffMs >= maxAgeCutoffMs;
  });
}
