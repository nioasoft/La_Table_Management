import { NextRequest, NextResponse } from "next/server";

import { viewerReportOf } from "@/data-access/pnl-publication";
import { fail, invalidBody } from "@/lib/hashavshevet/route-helpers";
import { pnlCopy } from "@/lib/pnl/copy";
import { excelResponse } from "@/lib/pnl/excel-response";
import { EXPORT_VIEW } from "@/lib/pnl/months";
import { narrowReport } from "@/lib/pnl/publication";
import type { CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { withPnlViewer } from "@/lib/pnl/viewer-route";
import { pnlViewerReportQuerySchema } from "@/schemas/pnl";

/** An approved month as the same Excel file the office downloads, from the approved copy and never from the live ledger. */
export async function GET(request: NextRequest, { params }: CompanyRouteContext): Promise<NextResponse> {
  return withPnlViewer(request, "pnl.viewer_export_failed", async (userId) => {
    const query = pnlViewerReportQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) return invalidBody(query.error);
    const found = await viewerReportOf(userId, (await params).id, query.data.month);
    return found ? excelResponse(narrowReport(found.report, EXPORT_VIEW), found.nameHe) : fail(pnlCopy.notApproved, 404);
  });
}
