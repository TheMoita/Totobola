import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { getVapidConfig } from "@/lib/notifications/web-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireSessionUser();
    const vapid = getVapidConfig();
    const db = getDb();

    const subs = await db
      .select({
        id: pushSubscriptions.id,
        endpoint: pushSubscriptions.endpoint,
        updatedAt: pushSubscriptions.updatedAt,
      })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, user.id));

    return NextResponse.json({
      configured: vapid !== null,
      publicKey: vapid?.publicKey ?? null,
      subscriptionCount: subs.length,
      endpoints: subs.map((s) => s.endpoint),
    });
  } catch (err) {
    return handleRouteError(
      err,
      "Não foi possível obter o estado das notificações."
    );
  }
}
