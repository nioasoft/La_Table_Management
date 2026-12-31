import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { startCronLog } from "@/lib/cron-logger";
import { runDebtReminders } from "@/lib/debt-aging/run";

/**
 * Daily supplier debt-aging job (Vercel Cron sends GET).
 * 1. Pulls the aging report of each brand company from Hashavshevet (H-Connect `reports`).
 * 2. Emails each supplier whose reminder is due today: due date (שוטף+30),
 *    then +5, +4, +3, +2 days, then daily. Only companies with reminders
 *    switched on send; the rest are planned and logged only.
 *
 * 3. Tells Reut about suppliers that got five reminders and still owe.
 *
 * Query: dry=true plans without sending; source=manual marks a manual run.
 */
export const maxDuration = 300;

function hasCronSecret(request: NextRequest, secret: string): boolean {
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error("CRON_SECRET must be configured");
    return NextResponse.json({ error: "Server misconfigured" }, { status: 503 });
  }
  if (!hasCronSecret(request, cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const dryRun = url.searchParams.get("dry") === "true";
  const log = await startCronLog("debt-reminders", url.searchParams.get("source") === "manual" ? "manual" : "cron");

  try {
    const summary = await runDebtReminders({ dryRun });
    const syncFailures = summary.sync.filter((s) => s.kind === "failed").length;
    await log.complete({
      emailsSent: summary.sent.length,
      emailsFailed: summary.failed.length,
      totalProcessed: summary.suppliersOwing,
      totalSkipped: summary.heldDryRun.length + summary.heldOther.length,
      totalFailed: summary.failed.length + syncFailures,
      summary: { ...summary },
    });
    return NextResponse.json({ ok: true, ...summary });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(JSON.stringify({ event: "cron.debt_reminders.failed", error: message.slice(0, 300) }));
    await log.complete({ totalFailed: 1 }, message);
    return NextResponse.json({ ok: false, error: "שגיאה בריצת תזכורות החוב" }, { status: 500 });
  }
}
