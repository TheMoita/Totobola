import type { CompetitionCategory } from "@/lib/leagues";

export interface RoundWindow {
  category: CompetitionCategory;
  startUtc: Date;
  endUtc: Date;
  weekKey: string;
}

function formatUtcYmd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function utcDayStart(date: Date, offsetDays: number): Date {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() + offsetDays,
      0,
      0,
      0,
      0
    )
  );
}

function utcDayEnd(date: Date, offsetDays: number): Date {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() + offsetDays,
      23,
      59,
      59,
      999
    )
  );
}

/**
 * Returns the Friday (00:00:00.000Z) to Monday (23:59:59.999Z) weekend window
 * for a given reference UTC date. If called Tue-Thu, returns the upcoming weekend;
 * if called Fri-Mon, returns the current weekend.
 */
export function getDomesticWeekendWindow(referenceUtc: Date): RoundWindow {
  const day = referenceUtc.getUTCDay(); // 0=Sun .. 6=Sat
  let offsetToFriday: number;
  if (day === 5) offsetToFriday = 0;
  else if (day === 6) offsetToFriday = -1;
  else if (day === 0) offsetToFriday = -2;
  else if (day === 1) offsetToFriday = -3;
  else offsetToFriday = 5 - day; // Tue(2)->+3, Wed(3)->+2, Thu(4)->+1

  const startUtc = utcDayStart(referenceUtc, offsetToFriday);
  const endUtc = utcDayEnd(referenceUtc, offsetToFriday + 3);

  return {
    category: "DOMESTIC",
    startUtc,
    endUtc,
    weekKey: `DOMESTIC-${formatUtcYmd(startUtc)}`,
  };
}

/**
 * Returns the Tuesday (00:00:00.000Z) to Sunday (23:59:59.999Z) European window.
 * Widened through Sunday so weekend finals (e.g. Champions League Saturday final)
 * are captured in the EUROPEAN competition.
 */
export function getEuropeanWeekWindow(referenceUtc: Date): RoundWindow {
  const day = referenceUtc.getUTCDay(); // 0=Sun .. 6=Sat
  let offsetToTuesday: number;
  if (day === 1) offsetToTuesday = 1; // Monday -> tomorrow (Tuesday)
  else if (day === 0) offsetToTuesday = -5; // Sunday -> Tuesday of same week
  else offsetToTuesday = 2 - day; // Tue(2)->0, Wed(3)->-1, Thu(4)->-2, Fri(5)->-3, Sat(6)->-4

  const startUtc = utcDayStart(referenceUtc, offsetToTuesday);
  const endUtc = utcDayEnd(referenceUtc, offsetToTuesday + 5); // Sunday

  return {
    category: "EUROPEAN",
    startUtc,
    endUtc,
    weekKey: `EUROPEAN-${formatUtcYmd(startUtc)}`,
  };
}

/**
 * Computes round lock time as the earliest kickoff minus `marginMinutes` (default 5).
 */
export function computeLockTimeUtc(
  kickoffsUtc: Date[],
  marginMinutes = 5
): Date {
  if (kickoffsUtc.length === 0) {
    throw new Error("Não é possível calcular lock_time_utc sem jogos.");
  }

  let earliestMs = kickoffsUtc[0].getTime();
  for (let i = 1; i < kickoffsUtc.length; i += 1) {
    const ms = kickoffsUtc[i].getTime();
    if (ms < earliestMs) {
      earliestMs = ms;
    }
  }

  return new Date(earliestMs - marginMinutes * 60_000);
}

/**
 * Returns true when `nowUtc` has reached or passed `lockTimeUtc`.
 */
export function isRoundLocked(
  lockTimeUtc: Date,
  nowUtc: Date = new Date()
): boolean {
  return nowUtc.getTime() >= lockTimeUtc.getTime();
}
