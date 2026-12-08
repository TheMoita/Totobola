import { NextResponse } from "next/server";
import {
  unauthorizedCronResponse,
  verifyCronAuthorization,
} from "@/lib/cron-auth";
import { generateRoundForCategory } from "@/lib/services/round-service";

export const dynamic = "force-dynamic";

async function handleRequest(request: Request) {
  const startedAt = Date.now();

  if (!verifyCronAuthorization(request)) {
    return unauthorizedCronResponse(startedAt);
  }

  try {
    const result = await generateRoundForCategory("DOMESTIC", {
      jobName: "cron-generate-weekend",
    });
    const durationMs = Date.now() - startedAt;

    if (result.espnFailed || result.reason === "espn_unavailable") {
      // Return HTTP 200 so cron-job.org does not auto-disable on transient ESPN outages.
      return NextResponse.json(
        {
          ok: false,
          warning: "espn_error",
          created: false,
          reason: result.reason ?? "espn_unavailable",
          weekKey: result.weekKey,
          errors: result.errors ?? [],
          durationMs,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        ...result,
        durationMs,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("Erro interno em /api/cron/generate-weekend:", err);
    return NextResponse.json(
      {
        ok: false,
        error: "Erro interno ao gerar jornada de fim de semana.",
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
