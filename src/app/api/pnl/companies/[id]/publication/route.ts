import { NextRequest, NextResponse } from "next/server";

import { loadMovements } from "@/data-access/pnl";
import { savePublication, withdrawPublication } from "@/data-access/pnl-publication";
import { fail, invalidBody } from "@/lib/hashavshevet/route-helpers";
import { pnlCopy } from "@/lib/pnl/copy";
import { loadReport } from "@/lib/pnl/load-report";
import { accountKeysOf, PUBLISHED_VIEW, viewerReport } from "@/lib/pnl/publication";
import { ok, withPnlCompany, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { pnlPublicationSchema } from "@/schemas/pnl";

/** Approves a month for its viewers, as it stands now, or hides it from them again. */
export async function PUT(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "edit", "pnl.publication_failed", async ({ company, userId, requestId }) => {
    const body = pnlPublicationSchema.safeParse(await request.json().catch(() => undefined));
    if (!body.success) return invalidBody(body.error);
    const { month, approved } = body.data;
    const log = (version: number | null) =>
      console.info(JSON.stringify({ event: "pnl.publication", requestId, company: company.fileName, userId, month, approved, version }));
    if (!approved) {
      await withdrawPublication(company.id, month);
      log(null);
      return ok({ month, approved });
    }

    const live = await loadReport(company.id, month, PUBLISHED_VIEW);
    if (!live.columns.find((c) => c.key === month)?.hasData) return fail(pnlCopy.nothingToApprove, 409);
    const report = viewerReport(live);
    const shown = new Set(report.columns.flatMap((c) => c.months));
    const sorted = [...shown].sort();
    const movements = await loadMovements(company.id, accountKeysOf(report), { from: sorted[0], to: sorted[sorted.length - 1] });
    const version = await savePublication({
      companyId: company.id,
      month,
      report,
      movements: movements.filter((m) => shown.has(m.valueDate.slice(0, 7))),
      userId,
    });
    log(version);
    return ok({ month, approved, version });
  });
}
