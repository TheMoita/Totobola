import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { matches, predictionItems, predictions, rounds } from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";
import { validatePredictionSlip } from "@/lib/domain/predictions";
import { isRoundLocked } from "@/lib/domain/windows";
import { handleRouteError } from "@/lib/http";

const submitPredictionSchema = z.object({
  roundId: z.string().uuid("Identificador de jornada inválido."),
  items: z
    .array(
      z.object({
        matchId: z.string().uuid("Identificador de jogo inválido."),
        pick1: z.boolean(),
        pickX: z.boolean(),
        pick2: z.boolean(),
        exactHome: z.number().int().min(0).max(99).nullable(),
        exactAway: z.number().int().min(0).max(99).nullable(),
      })
    )
    .min(1, "O boletim não pode estar vazio."),
});

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    const body = await request.json().catch(() => null);
    const parsed = submitPredictionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados do boletim inválidos." },
        { status: 400 }
      );
    }

    const db = getDb();
    const nowUtc = new Date();

    const [round] = await db
      .select()
      .from(rounds)
      .where(eq(rounds.id, parsed.data.roundId))
      .limit(1);

    if (!round) {
      return NextResponse.json(
        { error: "Jornada não encontrada." },
        { status: 404 }
      );
    }

    if (round.status !== "OPEN" || isRoundLocked(round.lockTimeUtc, nowUtc)) {
      if (round.status === "OPEN") {
        await db
          .update(rounds)
          .set({ status: "LOCKED" })
          .where(eq(rounds.id, round.id));
      }
      return NextResponse.json(
        { error: "O prazo de apostas para esta jornada já fechou." },
        { status: 423 }
      );
    }

    const roundMatches = await db
      .select()
      .from(matches)
      .where(eq(matches.roundId, round.id));

    const validation = validatePredictionSlip(
      roundMatches.map((m) => ({
        matchId: m.id,
        slotNumber: m.slotNumber,
        isExactScore: m.isExactScore,
      })),
      parsed.data.items
    );

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: validation.errors[0] ?? "Boletim inválido.",
          errors: validation.errors,
          stats: validation.stats,
        },
        { status: 400 }
      );
    }

    const [existingPrediction] = await db
      .select()
      .from(predictions)
      .where(
        and(eq(predictions.roundId, round.id), eq(predictions.userId, user.id))
      )
      .limit(1);

    let predictionId: string;
    let updatedAt = nowUtc;

    if (existingPrediction) {
      predictionId = existingPrediction.id;
      const [updatedPred] = await db
        .update(predictions)
        .set({ updatedAt: nowUtc })
        .where(eq(predictions.id, existingPrediction.id))
        .returning({ updatedAt: predictions.updatedAt });
      if (updatedPred) {
        updatedAt = updatedPred.updatedAt;
      }
    } else {
      const [insertedPred] = await db
        .insert(predictions)
        .values({
          roundId: round.id,
          userId: user.id,
          submittedAt: nowUtc,
          updatedAt: nowUtc,
          totalPoints: 0,
        })
        .returning({ id: predictions.id, updatedAt: predictions.updatedAt });
      predictionId = insertedPred.id;
      updatedAt = insertedPred.updatedAt;
    }

    for (const item of parsed.data.items) {
      await db
        .insert(predictionItems)
        .values({
          predictionId,
          matchId: item.matchId,
          pick1: item.pick1,
          pickX: item.pickX,
          pick2: item.pick2,
          exactHome: item.exactHome,
          exactAway: item.exactAway,
          pointsEarned: 0,
        })
        .onConflictDoUpdate({
          target: [predictionItems.predictionId, predictionItems.matchId],
          set: {
            pick1: item.pick1,
            pickX: item.pickX,
            pick2: item.pick2,
            exactHome: item.exactHome,
            exactAway: item.exactAway,
          },
        });
    }

    return NextResponse.json({
      ok: true,
      predictionId,
      updatedAt: updatedAt.toISOString(),
      warnings: validation.warnings,
      stats: validation.stats,
    });
  } catch (err) {
    return handleRouteError(err, "Não foi possível guardar o boletim.");
  }
}
