import { NextResponse } from "next/server";
import { resolveAppVersion } from "@/lib/domain/app-version";

export const dynamic = "force-dynamic";

export async function GET() {
  const version = resolveAppVersion(process.env);

  return NextResponse.json(
    { version },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
