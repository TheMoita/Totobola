import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import {
  getManualSyncCooldownRemainingSeconds,
  syncResultsFromEspn,
} from "@/lib/services/round-service";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" } as const;

export async function POST() {
  try {
    await requireSessionUser();

    const remainingSeconds = await getManualSyncCooldownRemainingSeconds();
    if (remainingSeconds > 0) {
      return NextResponse.json(
        {
          error: `Aguarda ${remainingSeconds}s antes de atualizar os resultados novamente.`,
          retryAfterSeconds: remainingSeconds,
        },
        { status: 429, headers: NO_STORE_HEADERS }
      );
    }

    const result = await syncResultsFromEspn({
      jobName: "manual-sync",
      smartPollingOnly: false,
    });

    return NextResponse.json(
      {
        ok: true,
        ...result,
        cooldownSeconds: result.espnFailed ? 0 : 120,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return handleRouteError(
      err,
      "Não foi possível atualizar os resultados manualmente."
    );
  }
}
