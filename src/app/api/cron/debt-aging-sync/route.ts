import { NextRequest, NextResponse } from "next/server";

import { debtSyncStore } from "@/data-access/debt-aging";
import { rejectUnlessCron } from "@/lib/cron-auth";
import { startCronLog } from "@/lib/cron-logger";
import { syncDebts } from "@/lib/debt-aging/sync";

/**
 * Early-morning pull of the debt-aging reports, so the screen is up to date
 * when Reut opens it. Only pulls: the reminders still go out from
 * /api/cron/debt-reminders at 10:00, which pulls again first.
 */
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const rejection = rejectUnlessCron(request);
  if (rejection) return rejection;

  const isManual = new URL(request.url).searchParams.get("source") === "manual";
  const log = await startCronLog("debt-aging-sync", isManual ? "manual" : "cron");
  try {
    const results = await syncDebts(debtSyncStore);
    const failed = results.filter((r) => r.kind === "failed").length;
    await log.complete({ totalProcessed: results.length, totalFailed: failed, summary: { results } });
    return NextResponse.json({ ok: failed === 0, results });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(JSON.stringify({ event: "cron.debt_aging_sync.failed", error: message.slice(0, 300) }));
    await log.complete({ totalFailed: 1 }, message);
    return NextResponse.json({ ok: false, error: "שגיאה בסנכרון גיול החובות" }, { status: 500 });
  }
}
