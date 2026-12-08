import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { syncResultsFromEspn } from "@/lib/services/round-service";

export async function POST() {
  try {
    await requireAdminUser();
    const result = await syncResultsFromEspn({
      jobName: "admin-sync",
      smartPollingOnly: false,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleRouteError(err, "Falha ao sincronizar resultados.");
  }
}
