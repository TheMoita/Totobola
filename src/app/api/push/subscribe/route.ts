import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { requireSessionUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const subscribeSchema = z.object({
  endpoint: z.string().url("Endpoint de subscrição inválido."),
  keys: z.object({
    p256dh: z.string().min(10, "Chave p256dh inválida."),
    auth: z.string().min(6, "Chave auth inválida."),
  }),
});

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    const body = await request.json().catch(() => null);
    const parsed = subscribeSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Subscrição push inválida.",
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const now = new Date();
    const userAgent = request.headers.get("user-agent")?.slice(0, 300) ?? null;

    await db
      .insert(pushSubscriptions)
      .values({
        userId: user.id,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
        userAgent,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          userId: user.id,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          userAgent,
          updatedAt: now,
        },
      });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(
      err,
      "Não foi possível registar a subscrição de notificações."
    );
  }
}
