import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { matches, predictionItems, predictions, rounds } from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";
import { validatePredictionSlip } from "@/lib/domain/predictions";
import { isRoundLocked } from "@/lib/domain/windows";
import { handleRouteError } from "@/lib/http";
import {
  getBettableMatches,
  getEffectiveLateEntryMaxDuplas,
  isLateEntryActive,
} from "@/lib/late-entry";
import { syncLateEntryAutoClose } from "@/lib/services/late-entry-service";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" } as const;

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
        { status: 400, headers: NO_STORE_HEADERS }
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
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const roundMatches = await db
      .select()
      .from(matches)
      .where(eq(matches.roundId, round.id));

    const [existingPrediction] = await db
      .select()
      .from(predictions)
      .where(
        and(eq(predictions.roundId, round.id), eq(predictions.userId, user.id))
      )
      .limit(1);

    const lockedNow =
      round.status !== "OPEN" || isRoundLocked(round.lockTimeUtc, nowUtc);

    let effectiveMatchesForValidation = roundMatches;
    let maxDuplasOverride: number | undefined;

    if (lockedNow) {
      const effectiveStatus = round.status === "OPEN" ? "LOCKED" : round.status;
      if (round.status === "OPEN") {
        await db
          .update(rounds)
          .set({ status: "LOCKED" })
          .where(eq(rounds.id, round.id));
      }

      const syncedLateEntryOpen = await syncLateEntryAutoClose(
        { ...round, status: effectiveStatus },
        roundMatches,
        nowUtc
      );

      if (
        !isLateEntryActive(
          {
            ...round,
            status: effectiveStatus,
            lateEntryOpen: syncedLateEntryOpen,
          },
          roundMatches,
          nowUtc
        )
      ) {
        return NextResponse.json(
          { error: "As apostas para esta jornada estão fechadas." },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      if (existingPrediction) {
        return NextResponse.json(
          { error: "Já submeteste o teu boletim para esta jornada." },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      const bettableMatches = getBettableMatches(roundMatches, nowUtc);
      const bettableIdSet = new Set(bettableMatches.map((m) => m.id));
      const roundMatchIdSet = new Set(roundMatches.map((m) => m.id));

      const startedMatchIds = parsed.data.items
        .filter(
          (item) =>
            roundMatchIdSet.has(item.matchId) && !bettableIdSet.has(item.matchId)
        )
        .map((item) => item.matchId);

      if (startedMatchIds.length > 0) {
        return NextResponse.json(
          {
            error:
              "Um ou mais jogos começaram entretanto e foram bloqueados. Revê os restantes jogos e volta a submeter.",
            startedMatchIds,
          },
          { status: 409, headers: NO_STORE_HEADERS }
        );
      }

      effectiveMatchesForValidation = bettableMatches;
      maxDuplasOverride = getEffectiveLateEntryMaxDuplas(
        roundMatches.length,
        bettableMatches
      );
    }

    const validation = validatePredictionSlip(
      effectiveMatchesForValidation.map((m) => ({
        matchId: m.id,
        slotNumber: m.slotNumber,
        isExactScore: m.isExactScore,
      })),
      parsed.data.items,
      maxDuplasOverride !== undefined ? { maxDuplasOverride } : undefined
    );

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: validation.errors[0] ?? "Boletim inválido.",
          errors: validation.errors,
          stats: validation.stats,
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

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

    return NextResponse.json(
      {
        ok: true,
        predictionId,
        updatedAt: updatedAt.toISOString(),
        warnings: validation.warnings,
        stats: validation.stats,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return handleRouteError(err, "Não foi possível guardar o boletim.");
  }
}
