import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

function hasCronSecret(request: NextRequest, secret: string): boolean {
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/**
 * Guard for /api/cron/* handlers. Returns the response to send when the caller
 * may not run the job, or null when it may.
 *
 * Call it first, before startCronLog: a rejected request must leave no trace in
 * the cron log. Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` on its
 * own once the env var is set.
 */
export function rejectUnlessCron(request: NextRequest): NextResponse | null {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error("CRON_SECRET must be configured");
    return NextResponse.json({ error: "Server misconfigured" }, { status: 503 });
  }
  if (!hasCronSecret(request, cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}
