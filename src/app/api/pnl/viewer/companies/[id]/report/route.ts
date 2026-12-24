import { NextRequest, NextResponse } from "next/server";

import { viewerReportOf } from "@/data-access/pnl-publication";
import { fail, invalidBody } from "@/lib/hashavshevet/route-helpers";
import { pnlCopy } from "@/lib/pnl/copy";
import { ok, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { withPnlViewer } from "@/lib/pnl/viewer-route";
import { pnlViewerReportQuerySchema } from "@/schemas/pnl";

/** An approved month as it was approved. 404 for another restaurant or a month not approved: both look the same. */
export async function GET(request: NextRequest, { params }: CompanyRouteContext): Promise<NextResponse> {
  return withPnlViewer(request, "pnl.viewer_report_failed", async (userId) => {
    const query = pnlViewerReportQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) return invalidBody(query.error);
    const found = await viewerReportOf(userId, (await params).id, query.data.month);
    return found ? ok(found.report) : fail(pnlCopy.notApproved, 404);
  });
}
