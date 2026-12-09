import type { CompetitionCategory } from "@/lib/leagues";

export interface RoundCategoryCandidate {
  status: "OPEN" | "LOCKED" | "FINISHED";
  lockTimeUtc: string | Date;
}

function toMs(value: string | Date): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

function isOpenForLock(
  round: RoundCategoryCandidate | null | undefined,
  nowMs: number
): boolean {
  if (!round) return false;
  return round.status === "OPEN" && toMs(round.lockTimeUtc) > nowMs;
}

function isEffectivelyLocked(
  round: RoundCategoryCandidate | null | undefined,
  nowMs: number
): boolean {
  if (!round) return false;
  return (
    round.status === "LOCKED" ||
    (round.status === "OPEN" && toMs(round.lockTimeUtc) <= nowMs)
  );
}

/**
 * Picks which competition category ("DOMESTIC" or "EUROPEAN") should be
 * pre-selected when opening the app:
 * 1. If both rounds are open (status === "OPEN" and lockTimeUtc > now), choose
 *    the one locking earliest (tie -> "DOMESTIC").
 * 2. If only one round is open, choose that one.
 * 3. If neither is open, prioritize LOCKED rounds (most recent lockTimeUtc).
 * 4. If both are FINISHED or missing, pick the most recent lockTimeUtc,
 *    falling back to "DOMESTIC".
 */
export function selectDefaultCategory(
  domesticRound: RoundCategoryCandidate | null | undefined,
  europeanRound: RoundCategoryCandidate | null | undefined,
  now: Date = new Date()
): CompetitionCategory {
  const nowMs = now.getTime();
  const domOpen = isOpenForLock(domesticRound, nowMs);
  const euroOpen = isOpenForLock(europeanRound, nowMs);

  if (domOpen && euroOpen && domesticRound && europeanRound) {
    return toMs(europeanRound.lockTimeUtc) < toMs(domesticRound.lockTimeUtc)
      ? "EUROPEAN"
      : "DOMESTIC";
  }

  if (domOpen) return "DOMESTIC";
  if (euroOpen) return "EUROPEAN";

  const domLocked = isEffectivelyLocked(domesticRound, nowMs);
  const euroLocked = isEffectivelyLocked(europeanRound, nowMs);

  if (domLocked && euroLocked && domesticRound && europeanRound) {
    return toMs(europeanRound.lockTimeUtc) > toMs(domesticRound.lockTimeUtc)
      ? "EUROPEAN"
      : "DOMESTIC";
  }

  if (domLocked) return "DOMESTIC";
  if (euroLocked) return "EUROPEAN";

  if (domesticRound && europeanRound) {
    return toMs(europeanRound.lockTimeUtc) > toMs(domesticRound.lockTimeUtc)
      ? "EUROPEAN"
      : "DOMESTIC";
  }

  if (europeanRound) return "EUROPEAN";

  return "DOMESTIC";
}
