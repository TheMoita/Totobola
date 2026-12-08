import { NextResponse } from "next/server";
import {
  unauthorizedCronResponse,
  verifyCronAuthorization,
} from "@/lib/cron-auth";
import { syncResultsFromEspn } from "@/lib/services/round-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleRequest(request: Request) {
  const startedAt = Date.now();

  if (!verifyCronAuthorization(request)) {
    return unauthorizedCronResponse(startedAt);
  }

  try {
    const result = await syncResultsFromEspn({
      jobName: "cron-sync-results",
      smartPollingOnly: true,
    });
    const durationMs = Date.now() - startedAt;

    if (result.espnFailed) {
      // Return HTTP 200 so cron-job.org does not auto-disable on transient ESPN outages.
      return NextResponse.json(
        {
          ok: false,
          warning: "espn_error",
          skipped: result.skipped,
          synced: result.synced,
          updatedMatches: result.updatedMatches,
          affectedRounds: result.affectedRounds,
          lockedRounds: result.lockedRounds,
          remindersSent: result.remindersSent,
          remindersSkipped: result.remindersSkipped,
          errors: result.errors,
          durationMs,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        skipped: result.skipped,
        synced: result.synced,
        updatedMatches: result.updatedMatches,
        affectedRounds: result.affectedRounds,
        lockedRounds: result.lockedRounds,
        remindersSent: result.remindersSent,
        remindersSkipped: result.remindersSkipped,
        errors: result.errors,
        durationMs,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("Erro interno em /api/cron/sync-results:", err);
    return NextResponse.json(
      {
        ok: false,
        error: "Erro interno ao sincronizar resultados.",
        durationMs: Date.now() - startedAt,
      },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handleRequest(request);
}

export async function POST(request: Request) {
  return handleRequest(request);
}
