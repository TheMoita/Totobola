import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { matches, rounds, syncLogs } from "@/db/schema";
import { requireAdminUser } from "@/lib/auth";
import { getBettableMatches, getEffectiveRoundStatus } from "@/lib/late-entry";
import { handleRouteError } from "@/lib/http";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" } as const;

const lateEntryBodySchema = z.object({
  open: z.boolean(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdminUser();
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = lateEntryBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Pedido inválido. Indica { open: boolean }." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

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
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const roundMatches = await db
      .select()
      .from(matches)
      .where(eq(matches.roundId, round.id));

    const effectiveStatus = getEffectiveRoundStatus(round, nowUtc);
    if (round.status === "OPEN" && effectiveStatus === "LOCKED") {
      await db
        .update(rounds)
        .set({ status: "LOCKED" })
        .where(eq(rounds.id, round.id));
    }

    const bettableMatches = getBettableMatches(roundMatches, nowUtc);

    if (parsed.data.open) {
      if (effectiveStatus === "OPEN") {
        return NextResponse.json(
          { error: "A jornada ainda está aberta para apostas normais." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      if (effectiveStatus === "FINISHED") {
        return NextResponse.json(
          { error: "A jornada já terminou." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      if (bettableMatches.length === 0) {
        return NextResponse.json(
          { error: "Não existem jogos por começar nesta jornada." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      await db
        .update(rounds)
        .set({ lateEntryOpen: true })
        .where(eq(rounds.id, round.id));

      await db.insert(syncLogs).values({
        jobName: "admin-late-entry",
        status: "ok",
        details: `${admin.displayName} abriu apostas tardias em ${round.category} #${round.roundNumber} (${bettableMatches.length} jogo(s) por começar).`,
      });

      return NextResponse.json(
        {
          ok: true,
          roundId: round.id,
          status: effectiveStatus,
          lateEntryOpen: true,
          lateEntryActive: true,
          bettableMatchesCount: bettableMatches.length,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    await db
      .update(rounds)
      .set({ lateEntryOpen: false })
      .where(eq(rounds.id, round.id));

    await db.insert(syncLogs).values({
      jobName: "admin-late-entry",
      status: "ok",
      details: `${admin.displayName} fechou apostas tardias em ${round.category} #${round.roundNumber}.`,
    });

    return NextResponse.json(
      {
        ok: true,
        roundId: round.id,
        status: effectiveStatus,
        lateEntryOpen: false,
        lateEntryActive: false,
        bettableMatchesCount: bettableMatches.length,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return handleRouteError(
      err,
      "Não foi possível atualizar as apostas tardias desta jornada."
    );
  }
}
