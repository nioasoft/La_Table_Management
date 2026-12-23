import { NextRequest, NextResponse } from "next/server";

import { viewerMovementsOf } from "@/data-access/pnl-publication";
import { fail, invalidBody } from "@/lib/hashavshevet/route-helpers";
import { pnlCopy } from "@/lib/pnl/copy";
import { rowAccounts } from "@/lib/pnl/publication";
import { ok, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { withPnlViewer } from "@/lib/pnl/viewer-route";
import { pnlMovementsQuerySchema, pnlViewerReportQuerySchema } from "@/schemas/pnl";

/** The movements behind one amount of an approved report, from its frozen copy and never from the live ledger. */
export async function GET(request: NextRequest, { params }: CompanyRouteContext): Promise<NextResponse> {
  return withPnlViewer(request, "pnl.viewer_movements_failed", async (userId) => {
    const search = Object.fromEntries(request.nextUrl.searchParams);
    const approved = pnlViewerReportQuerySchema.safeParse(search);
    if (!approved.success) return invalidBody(approved.error);
    const query = pnlMovementsQuerySchema.safeParse(search);
    if (!query.success) return invalidBody(query.error);

    const found = await viewerMovementsOf(userId, (await params).id, approved.data.month);
    const accounts = found && rowAccounts(found.report, query.data);
    if (!found || !accounts) return fail(pnlCopy.notApproved, 404);
    const { from, to } = query.data;
    const monthOf = (valueDate: string) => valueDate.slice(0, 7);
    return ok(found.movements.filter((m) => accounts.includes(m.accountKey) && monthOf(m.valueDate) >= from && monthOf(m.valueDate) <= to));
  });
}
