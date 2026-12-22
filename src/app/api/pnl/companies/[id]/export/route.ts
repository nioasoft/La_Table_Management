import { NextRequest, NextResponse } from "next/server";

import { shortCompanyName } from "@/lib/debt-aging/copy";
import { invalidBody } from "@/lib/hashavshevet/route-helpers";
import { pnlCopy } from "@/lib/pnl/copy";
import { reportWorkbook } from "@/lib/pnl/excel";
import { loadReport } from "@/lib/pnl/load-report";
import { EXPORT_VIEW } from "@/lib/pnl/months";
import { withPnlCompany, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { pnlReportQuerySchema } from "@/schemas/pnl";

/** The year up to the report month as an Excel file, laid out like the sheet Reut keeps today. */
export async function GET(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "view", "pnl.export_failed", async ({ company }) => {
    const query = pnlReportQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) return invalidBody(query.error);
    const name = shortCompanyName(company.nameHe);
    const bytes = reportWorkbook(await loadReport(company.id, query.data.month, EXPORT_VIEW), name);
    const fileName = encodeURIComponent(`${pnlCopy.pageTitle} ${name} ${query.data.month}.xlsx`);
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="pnl-${query.data.month}.xlsx"; filename*=UTF-8''${fileName}`,
        "Cache-Control": "private, no-store",
      },
    });
  });
}
