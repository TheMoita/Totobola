import crypto from "node:crypto";
import { NextResponse } from "next/server";

/**
 * Fail-closed Bearer token verification for /api/cron/* endpoints using
 * constant-time comparison (`crypto.timingSafeEqual`).
 */
export function verifyCronAuthorization(request: Request): boolean {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) {
    return false;
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }

  const provided = authHeader.slice("Bearer ".length);
  if (!provided) {
    return false;
  }

  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function unauthorizedCronResponse(startedAtMs: number) {
  return NextResponse.json(
    {
      ok: false,
      error: "Não autorizado.",
      durationMs: Date.now() - startedAtMs,
    },
    { status: 401 }
  );
}
