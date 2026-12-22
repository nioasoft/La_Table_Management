import { NextRequest, NextResponse } from "next/server";

import { invalidBody } from "@/lib/hashavshevet/route-helpers";
import { loadReport } from "@/lib/pnl/load-report";
import { ok, withPnlCompany, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { pnlReportQuerySchema } from "@/schemas/pnl";

/** The report of one company and month, built from the stored movements. */
export async function GET(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "view", "pnl.report_failed", async ({ company }) => {
    const query = pnlReportQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) return invalidBody(query.error);
    const { month, ...view } = query.data;
    return ok(await loadReport(company.id, month, view));
  });
}
