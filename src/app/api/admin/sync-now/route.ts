import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { syncResultsFromEspn } from "@/lib/services/round-service";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await requireAdminUser();
    const result = await syncResultsFromEspn({
      jobName: "admin-sync",
      smartPollingOnly: false,
    });
    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    return handleRouteError(err, "Falha ao sincronizar resultados.");
  }
}
