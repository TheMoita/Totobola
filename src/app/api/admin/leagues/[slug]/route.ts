import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { leaguesConfig } from "@/db/schema";
import { requireAdminUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";

const patchLeagueSchema = z.object({
  isEnabled: z.boolean(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    await requireAdminUser();
    const { slug } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = patchLeagueSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Estado isEnabled inválido." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [updated] = await db
      .update(leaguesConfig)
      .set({
        isEnabled: parsed.data.isEnabled,
        updatedAt: new Date(),
      })
      .where(eq(leaguesConfig.slug, decodeURIComponent(slug)))
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Liga não encontrada." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      league: { ...updated, updatedAt: updated.updatedAt.toISOString() },
    });
  } catch (err) {
    return handleRouteError(err, "Não foi possível atualizar a liga.");
  }
}
