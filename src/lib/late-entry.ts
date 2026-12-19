import { getMaxDuplasForMatchCount } from "@/lib/domain/predictions";
import { isRoundLocked } from "@/lib/domain/windows";
import type { MatchStatus } from "@/lib/providers/espn";

export interface LateEntryRoundCandidate {
  status: "OPEN" | "LOCKED" | "FINISHED";
  lockTimeUtc: Date | string;
  lateEntryOpen?: boolean;
}

export interface BettableMatchCandidate {
  id: string;
  status: MatchStatus;
  kickoffUtc: Date | string;
  isExactScore?: boolean;
  slotNumber?: number;
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * Devolve o estado efetivo da jornada tendo em conta `lockTimeUtc`.
 */
export function getEffectiveRoundStatus(
  round: LateEntryRoundCandidate,
  now: Date = new Date()
): "OPEN" | "LOCKED" | "FINISHED" {
  if (
    round.status === "OPEN" &&
    isRoundLocked(toDate(round.lockTimeUtc), now)
  ) {
    return "LOCKED";
  }
  return round.status;
}

/**
 * Um jogo só pode ser apostado se estiver agendado e ainda não tiver começado.
 */
export function isMatchBettable(
  match: BettableMatchCandidate,
  now: Date = new Date()
): boolean {
  if (match.status !== "SCHEDULED") {
    return false;
  }
  return toDate(match.kickoffUtc).getTime() > now.getTime();
}

export function getBettableMatches<T extends BettableMatchCandidate>(
  matches: T[],
  now: Date = new Date()
): T[] {
  return matches.filter((m) => isMatchBettable(m, now));
}

/**
 * As apostas tardias só estão ativas se a jornada estiver `LOCKED`,
 * o admin as tiver aberto e ainda existir pelo menos 1 jogo por começar.
 */
export function isLateEntryActive(
  round: LateEntryRoundCandidate,
  matches: BettableMatchCandidate[],
  now: Date = new Date()
): boolean {
  return (
    getEffectiveRoundStatus(round, now) === "LOCKED" &&
    Boolean(round.lateEntryOpen) &&
    getBettableMatches(matches, now).length > 0
  );
}

export function canUserSubmitLate(
  round: LateEntryRoundCandidate,
  matches: BettableMatchCandidate[],
  hasSubmittedSlip: boolean,
  now: Date = new Date()
): boolean {
  return isLateEntryActive(round, matches, now) && !hasSubmittedSlip;
}

/**
 * Regras de visibilidade da aba Comparar:
 * - OPEN: ninguém vê (false);
 * - LOCKED com apostas tardias ativas: apenas quem já submeteu vê;
 * - LOCKED normal ou FINISHED: todos veem.
 */
export function canUserViewCompare(
  round: LateEntryRoundCandidate,
  matches: BettableMatchCandidate[],
  hasSubmittedSlip: boolean,
  now: Date = new Date()
): boolean {
  if (getEffectiveRoundStatus(round, now) === "OPEN") {
    return false;
  }
  if (isLateEntryActive(round, matches, now)) {
    return hasSubmittedSlip;
  }
  return true;
}

export function shouldAutoCloseLateEntry(
  round: LateEntryRoundCandidate,
  matches: BettableMatchCandidate[],
  now: Date = new Date()
): boolean {
  if (!round.lateEntryOpen) {
    return false;
  }
  if (round.status === "FINISHED") {
    return true;
  }
  return (
    getEffectiveRoundStatus(round, now) === "LOCKED" &&
    getBettableMatches(matches, now).length === 0
  );
}

/**
 * Mantém o limite normal de duplas da jornada completa, limitado apenas
 * ao número de jogos 1X2 ainda por começar.
 */
export function getEffectiveLateEntryMaxDuplas(
  allRoundMatchCount: number,
  bettableMatches: Array<{ isExactScore: boolean }>
): number {
  const bettable1x2Count = bettableMatches.filter((m) => !m.isExactScore).length;
  return Math.min(getMaxDuplasForMatchCount(allRoundMatchCount), bettable1x2Count);
}
