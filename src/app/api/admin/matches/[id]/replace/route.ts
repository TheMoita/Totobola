import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { matches, rounds, syncLogs } from "@/db/schema";
import { requireAdminUser } from "@/lib/auth";
import { computeLockTimeUtc, isRoundLocked } from "@/lib/domain/windows";
import { handleRouteError } from "@/lib/http";

const replaceMatchSchema = z.object({
  leagueSlug: z.string().min(1),
  homeTeam: z.string().trim().min(2).max(60),
  awayTeam: z.string().trim().min(2).max(60),
  kickoffUtc: z.string().datetime({ offset: true }),
  espnEventId: z.string().trim().min(1).optional(),
  homeLogo: z.string().url().nullable().optional(),
  awayLogo: z.string().url().nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdminUser();
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = replaceMatchSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados de substituição inválidos." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [existingMatch] = await db
      .select()
      .from(matches)
      .where(eq(matches.id, id))
      .limit(1);

    if (!existingMatch) {
      return NextResponse.json(
        { error: "Jogo não encontrado." },
        { status: 404 }
      );
    }

    const [round] = await db
      .select()
      .from(rounds)
      .where(eq(rounds.id, existingMatch.roundId))
      .limit(1);

    if (!round || round.status !== "OPEN" || isRoundLocked(round.lockTimeUtc)) {
      return NextResponse.json(
        {
          error:
            "Só é possível substituir um jogo antes do fecho da jornada.",
        },
        { status: 423 }
      );
    }

    const newKickoff = new Date(parsed.data.kickoffUtc);
    const newEventId =
      parsed.data.espnEventId ?? `manual-${Date.now()}-${existingMatch.slotNumber}`;

    const [updatedMatch] = await db
      .update(matches)
      .set({
        leagueSlug: parsed.data.leagueSlug,
        homeTeam: parsed.data.homeTeam,
        awayTeam: parsed.data.awayTeam,
        kickoffUtc: newKickoff,
        espnEventId: newEventId,
        homeTeamId: null,
        awayTeamId: null,
        homeLogo: parsed.data.homeLogo ?? null,
        awayLogo: parsed.data.awayLogo ?? null,
        status: "SCHEDULED",
        homeScore90: null,
        awayScore90: null,
        manualOverride: true,
      })
      .where(eq(matches.id, id))
      .returning();

    const allRoundMatches = await db
      .select()
      .from(matches)
      .where(eq(matches.roundId, round.id));

    const nextLockTime = computeLockTimeUtc(
      allRoundMatches.map((m) => m.kickoffUtc)
    );

    await db
      .update(rounds)
      .set({ lockTimeUtc: nextLockTime })
      .where(eq(rounds.id, round.id));

    await db.insert(syncLogs).values({
      jobName: "admin-replace-match",
      status: "ok",
      details: `${admin.displayName} substituiu o Jogo #${existingMatch.slotNumber} (${existingMatch.homeTeam} vs ${existingMatch.awayTeam}) por ${parsed.data.homeTeam} vs ${parsed.data.awayTeam}.`,
    });

    return NextResponse.json({
      match: {
        ...updatedMatch,
        kickoffUtc: updatedMatch.kickoffUtc.toISOString(),
      },
      lockTimeUtc: nextLockTime.toISOString(),
    });
  } catch (err) {
    return handleRouteError(err, "Não foi possível substituir o jogo.");
  }
}
