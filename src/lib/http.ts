import { NextResponse } from "next/server";
import { AuthError } from "@/lib/auth";

export function handleRouteError(err: unknown, fallbackMessage: string) {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error(fallbackMessage, err);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
