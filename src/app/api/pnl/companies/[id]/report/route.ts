import { NextRequest, NextResponse } from "next/server";

import { listOutsideChecks } from "@/data-access/pnl";
import { getPublication } from "@/data-access/pnl-publication";
import { loadRevenueCheckSource } from "@/data-access/pnl-revenue-check";
import { invalidBody } from "@/lib/hashavshevet/route-helpers";
import { loadReport } from "@/lib/pnl/load-report";
import { buildRevenueCheck, reportIncome } from "@/lib/pnl/revenue-check";
import { changedSince, PUBLISHED_VIEW } from "@/lib/pnl/publication";
import { ok, withPnlCompany, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { pnlReportQuerySchema } from "@/schemas/pnl";

/** Whether the month is approved for its viewers, and whether they would see something else if it were approved now. */
async function publicationOf(companyId: string, month: string) {
  const publication = await getPublication(companyId, month);
  if (!publication) return null;
  const live = await loadReport(companyId, month, PUBLISHED_VIEW);
  return { publishedAt: publication.publishedAt, changed: changedSince(publication.report, live) };
}

/** The report of one company and month, built from the stored movements, and its income against Tabit. */
export async function GET(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "view", "pnl.report_failed", async ({ company }) => {
    const query = pnlReportQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) return invalidBody(query.error);
    const { month, ...view } = query.data;
    const [report, source, outsideChecks, publication] = await Promise.all([
      loadReport(company.id, month, view),
      loadRevenueCheckSource(company.id, month),
      listOutsideChecks(company.id, month),
      publicationOf(company.id, month),
    ]);
    const revenueCheck = source && buildRevenueCheck({ ...source, ledger: reportIncome(report, source.incomeAccounts) });
    return ok({ ...report, revenueCheck, outsideChecks, publication });
  });
}
