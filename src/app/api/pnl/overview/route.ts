import { NextRequest, NextResponse } from "next/server";

import { isAuthError, requirePnlPermission } from "@/lib/api-middleware";
import { invalidBody, requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";
import { loadOverview } from "@/lib/pnl/load-overview";
import { ok } from "@/lib/pnl/route-helpers";
import { pnlOverviewQuerySchema } from "@/schemas/pnl";

/** All the restaurants side by side. For whoever manages the reports, so it asks for the edit right although it only reads. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authResult = await requirePnlPermission(request, "edit");
  if (isAuthError(authResult)) return authResult;
  const query = pnlOverviewQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return invalidBody(query.error);
  try {
    return ok(await loadOverview(query.data.month));
  } catch (err) {
    return serverFail("pnl.overview_failed", requestIdOf(request), err);
  }
}
