import { NextRequest, NextResponse } from "next/server";

import { listOutsideChecks } from "@/data-access/pnl";
import { loadRevenueCheckSource } from "@/data-access/pnl-revenue-check";
import { invalidBody } from "@/lib/hashavshevet/route-helpers";
import { loadReport } from "@/lib/pnl/load-report";
import { buildRevenueCheck, reportIncome } from "@/lib/pnl/revenue-check";
import { ok, withPnlCompany, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { pnlReportQuerySchema } from "@/schemas/pnl";

/** The report of one company and month, built from the stored movements, and its income against Tabit. */
export async function GET(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "view", "pnl.report_failed", async ({ company }) => {
    const query = pnlReportQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) return invalidBody(query.error);
    const { month, ...view } = query.data;
    const [report, source, outsideChecks] = await Promise.all([
      loadReport(company.id, month, view),
      loadRevenueCheckSource(company.id, month),
      listOutsideChecks(company.id, month),
    ]);
    const revenueCheck = source && buildRevenueCheck({ ...source, ledger: reportIncome(report, source.incomeAccounts) });
    return ok({ ...report, revenueCheck, outsideChecks });
  });
}
