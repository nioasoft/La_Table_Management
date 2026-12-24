import { NextRequest, NextResponse } from "next/server";

import { invalidBody } from "@/lib/hashavshevet/route-helpers";
import { excelResponse } from "@/lib/pnl/excel-response";
import { loadReport } from "@/lib/pnl/load-report";
import { EXPORT_VIEW } from "@/lib/pnl/months";
import { withPnlCompany, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { pnlReportQuerySchema } from "@/schemas/pnl";

/** The year up to the report month as an Excel file, laid out like the sheet Reut keeps today. */
export async function GET(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "view", "pnl.export_failed", async ({ company }) => {
    const query = pnlReportQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) return invalidBody(query.error);
    return excelResponse(await loadReport(company.id, query.data.month, EXPORT_VIEW), company.nameHe);
  });
}
