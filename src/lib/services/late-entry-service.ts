import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { rounds } from "@/db/schema";
import {
  shouldAutoCloseLateEntry,
  type BettableMatchCandidate,
} from "@/lib/late-entry";

/**
 * Fecha automaticamente `late_entry_open = false` na BD se a jornada tiver
 * terminado ou se já não existir nenhum jogo por começar.
 */
export async function syncLateEntryAutoClose(
  round: {
    id: string;
    status: "OPEN" | "LOCKED" | "FINISHED";
    lockTimeUtc: Date;
    lateEntryOpen: boolean;
  },
  roundMatches: BettableMatchCandidate[],
  now: Date = new Date()
): Promise<boolean> {
  if (!shouldAutoCloseLateEntry(round, roundMatches, now)) {
    return round.lateEntryOpen;
  }

  const db = getDb();
  await db
    .update(rounds)
    .set({ lateEntryOpen: false })
    .where(eq(rounds.id, round.id));

  return false;
}
