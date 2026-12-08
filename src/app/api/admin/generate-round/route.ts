import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { generateRoundForCategory } from "@/lib/services/round-service";

const generateSchema = z.object({
  category: z.enum(["DOMESTIC", "EUROPEAN"]),
});

export async function POST(request: Request) {
  try {
    await requireAdminUser();
    const body = await request.json().catch(() => null);
    const parsed = generateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Categoria inválida. Usa DOMESTIC ou EUROPEAN." },
        { status: 400 }
      );
    }

    const result = await generateRoundForCategory(parsed.data.category, {
      jobName: "admin-generate",
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return handleRouteError(err, "Não foi possível gerar a jornada.");
  }
}
