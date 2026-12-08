import { eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  matches,
  predictionItems,
  predictions,
  roundReminders,
  rounds,
  syncLogs,
} from "@/db/schema";
import { requireAdminUser } from "@/lib/auth";
import { isRoundLocked } from "@/lib/domain/windows";
import { handleRouteError } from "@/lib/http";
import { generateRoundForCategory } from "@/lib/services/round-service";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdminUser();
    const { id } = await context.params;
    const db = getDb();
    const nowUtc = new Date();

    const [round] = await db
      .select()
      .from(rounds)
      .where(eq(rounds.id, id))
      .limit(1);

    if (!round) {
      return NextResponse.json(
        { error: "Jornada não encontrada." },
        { status: 404 }
      );
    }

    if (round.status !== "OPEN" || isRoundLocked(round.lockTimeUtc, nowUtc)) {
      return NextResponse.json(
        {
          error:
            "Só é possível regenerar jornadas com estado OPEN (antes do fecho).",
        },
        { status: 409 }
      );
    }

    const existingPredictions = await db
      .select({ id: predictions.id })
      .from(predictions)
      .where(eq(predictions.roundId, round.id));

    const predictionIds = existingPredictions.map((p) => p.id);
    const deletedPredictionsCount = predictionIds.length;

    // Neon HTTP executes `db.batch([...])` atomically inside a single PostgreSQL transaction.
    if (predictionIds.length > 0) {
      await db.batch([
        db
          .delete(predictionItems)
          .where(inArray(predictionItems.predictionId, predictionIds)),
        db.delete(predictions).where(eq(predictions.roundId, round.id)),
        db.delete(roundReminders).where(eq(roundReminders.roundId, round.id)),
        db.delete(matches).where(eq(matches.roundId, round.id)),
        db.delete(rounds).where(eq(rounds.id, round.id)),
      ]);
    } else {
      await db.batch([
        db.delete(predictions).where(eq(predictions.roundId, round.id)),
        db.delete(roundReminders).where(eq(roundReminders.roundId, round.id)),
        db.delete(matches).where(eq(matches.roundId, round.id)),
        db.delete(rounds).where(eq(rounds.id, round.id)),
      ]);
    }

    const generated = await generateRoundForCategory(round.category, {
      referenceUtc: nowUtc,
      jobName: "admin-regenerate",
    });

    await db.insert(syncLogs).values({
      jobName: "admin-regenerate",
      status: generated.created ? "ok" : "warning",
      details: `${admin.displayName} regenerou a jornada ${round.category} #${round.roundNumber} (${deletedPredictionsCount} boletins apagados). Nova jornada: ${generated.created ? `#${generated.roundNumber} com ${generated.totalMatches} jogos` : generated.reason}.`,
    });

    return NextResponse.json({
      ok: generated.created,
      deletedPredictionsCount,
      ...generated,
    });
  } catch (err) {
    return handleRouteError(err, "Não foi possível regenerar a jornada.");
  }
}
