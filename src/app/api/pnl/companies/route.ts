import { NextRequest, NextResponse } from "next/server";

import { listPnlCompanies } from "@/data-access/pnl";
import { getPnlPermission, isAuthError, requirePnlPermission } from "@/lib/api-middleware";
import { israelToday } from "@/lib/debt-aging/schedule";
import { requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";
import { lastFullMonth } from "@/lib/pnl/months";
import { ok } from "@/lib/pnl/route-helpers";

/** What the report screen opens with: the companies, the last full month in Israel, and the user's edit right. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authResult = await requirePnlPermission(request, "view");
  if (isAuthError(authResult)) return authResult;
  try {
    const [companies, permission] = await Promise.all([listPnlCompanies(), getPnlPermission(authResult.user.id)]);
    return ok({ companies, defaultMonth: lastFullMonth(israelToday()), canEdit: permission.edit });
  } catch (err) {
    return serverFail("pnl.companies_failed", requestIdOf(request), err);
  }
}
