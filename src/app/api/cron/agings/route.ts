import { NextRequest, NextResponse } from "next/server";

import { runAging, type AgingRunMode } from "@/lib/agings/run";
import { isAgingKind } from "@/lib/agings/types";
import { rejectUnlessCron } from "@/lib/cron-auth";
import { startCronLog } from "@/lib/cron-logger";

/**
 * Daily job of one aging (?kind=customers|suppliers|intercompany).
 * mode=sync — the early pull, so the screen is up to date in the morning.
 * mode=send — pulls again, then emails whatever is due and switched on.
 * mode=dry  — pulls and plans; the default, so a bare call never emails.
 */
export const maxDuration = 300;

const MODES: readonly AgingRunMode[] = ["sync", "dry", "send"];

export async function GET(request: NextRequest) {
  const rejection = rejectUnlessCron(request);
  if (rejection) return rejection;

  const query = new URL(request.url).searchParams;
  const kind = query.get("kind") ?? "";
  const mode = MODES.find((m) => m === (query.get("mode") ?? "dry"));
  if (!isAgingKind(kind) || !mode) return NextResponse.json({ error: "Unknown kind or mode" }, { status: 400 });

  const log = await startCronLog(`aging-${kind}`, query.get("source") === "manual" ? "manual" : "cron");
  try {
    const summary = await runAging(kind, mode);
    const syncFailures = summary.sync.filter((s) => s.kind === "failed").length;
    await log.complete({
      emailsSent: summary.sent.length,
      emailsFailed: summary.failed.length,
      totalProcessed: summary.sync.length,
      totalSkipped: summary.held.length,
      totalFailed: summary.failed.length + syncFailures,
      summary: { ...summary },
    });
    return NextResponse.json({ ok: true, ...summary });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(JSON.stringify({ event: "cron.agings.failed", kind, mode, error: message.slice(0, 300) }));
    await log.complete({ totalFailed: 1 }, message);
    return NextResponse.json({ ok: false, error: "שגיאה בריצת הגיול" }, { status: 500 });
  }
}
