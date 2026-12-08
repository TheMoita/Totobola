import type { CompetitionCategory } from "@/lib/leagues";

export const REMINDER_TYPE_2H = "2h_before_lock";
export const REMINDER_WINDOW_MS = 2 * 60 * 60 * 1000;

export interface ReminderRoundCandidate {
  id: string;
  roundNumber: number;
  category: CompetitionCategory;
  status: string;
  lockTimeUtc: Date;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/**
 * Returns true when an OPEN round is strictly inside the 2-hour window
 * before `lockTimeUtc` (`lockTimeUtc - 2h <= nowUtc < lockTimeUtc`).
 */
export function isRoundInReminderWindow(
  round: Pick<ReminderRoundCandidate, "status" | "lockTimeUtc">,
  nowUtc: Date
): boolean {
  if (round.status !== "OPEN") {
    return false;
  }
  const nowMs = nowUtc.getTime();
  const lockMs = round.lockTimeUtc.getTime();
  return nowMs >= lockMs - REMINDER_WINDOW_MS && nowMs < lockMs;
}

/**
 * Selects users who have NOT submitted a prediction for the round,
 * have NOT already been reminded for this round, and HAVE >= 1 push subscription.
 */
export function selectUsersNeedingReminder(params: {
  allUserIds: Iterable<string>;
  submittedUserIds: Iterable<string>;
  alreadyRemindedUserIds: Iterable<string>;
  subscribedUserIds: Iterable<string>;
}): string[] {
  const submitted = new Set(params.submittedUserIds);
  const reminded = new Set(params.alreadyRemindedUserIds);
  const subscribed = new Set(params.subscribedUserIds);

  const targets: string[] = [];
  for (const userId of params.allUserIds) {
    if (submitted.has(userId)) continue;
    if (reminded.has(userId)) continue;
    if (!subscribed.has(userId)) continue;
    targets.push(userId);
  }
  return targets;
}

export function buildReminderPayload(
  round: Pick<ReminderRoundCandidate, "id" | "roundNumber" | "category">
): PushNotificationPayload {
  const categoryLabel =
    round.category === "DOMESTIC" ? "Ligas" : "Europeias";
  return {
    title: `Totobola • Jornada ${round.roundNumber} a fechar`,
    body: `Faltam menos de 2 horas para fechar a jornada (${categoryLabel}). Submete o teu boletim!`,
    url: "/",
    tag: `reminder-round-${round.id}`,
  };
}
