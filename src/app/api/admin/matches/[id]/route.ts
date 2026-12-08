import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { matches, syncLogs } from "@/db/schema";
import { requireAdminUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { recalculateRoundScores } from "@/lib/services/scoring-service";

const overrideMatchSchema = z.object({
  status: z.enum([
    "SCHEDULED",
    "IN_PROGRESS",
    "FINISHED",
    "POSTPONED",
    "CANCELED",
  ]),
  homeScore90: z.number().int().min(0).max(99).nullable(),
  awayScore90: z.number().int().min(0).max(99).nullable(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdminUser();
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = overrideMatchSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados de resultado inválidos." },
        { status: 400 }
      );
    }

    if (
      parsed.data.status === "FINISHED" &&
      (parsed.data.homeScore90 === null || parsed.data.awayScore90 === null)
    ) {
      return NextResponse.json(
        {
          error:
            "Um jogo terminado requer golos válidos (casa e fora) aos 90 minutos.",
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(matches)
      .where(eq(matches.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Jogo não encontrado." },
        { status: 404 }
      );
    }

    const [updated] = await db
      .update(matches)
      .set({
        status: parsed.data.status,
        homeScore90: parsed.data.homeScore90,
        awayScore90: parsed.data.awayScore90,
        manualOverride: true,
      })
      .where(eq(matches.id, id))
      .returning();

    const recalc = await recalculateRoundScores(existing.roundId);

    await db.insert(syncLogs).values({
      jobName: "admin-manual-override",
      status: "ok",
      details: `${admin.displayName} atualizou manualmente ${existing.homeTeam} vs ${existing.awayTeam} -> ${parsed.data.status} (${parsed.data.homeScore90 ?? "-"}-${parsed.data.awayScore90 ?? "-"}).`,
    });

    return NextResponse.json({
      match: {
        ...updated,
        kickoffUtc: updated.kickoffUtc.toISOString(),
      },
      recalc,
    });
  } catch (err) {
    return handleRouteError(
      err,
      "Não foi possível aplicar o resultado manual."
    );
  }
}
