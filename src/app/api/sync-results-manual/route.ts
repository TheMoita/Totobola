import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import {
  getManualSyncCooldownRemainingSeconds,
  syncResultsFromEspn,
} from "@/lib/services/round-service";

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
        { status: 429 }
      );
    }

    const result = await syncResultsFromEspn({
      jobName: "manual-sync",
      smartPollingOnly: false,
    });

    return NextResponse.json({
      ok: true,
      ...result,
      cooldownSeconds: 120,
    });
  } catch (err) {
    return handleRouteError(
      err,
      "Não foi possível atualizar os resultados manualmente."
    );
  }
}
