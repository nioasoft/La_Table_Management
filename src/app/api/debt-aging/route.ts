import { NextRequest, NextResponse } from "next/server";

import { loadDebtOverviewData } from "@/data-access/debt-aging";
import { isAuthError, requireAdminOrSuperUser } from "@/lib/api-middleware";
import { buildDebtOverview } from "@/lib/debt-aging/overview";
import { isIsraelWorkdayIso, israelToday } from "@/lib/debt-aging/schedule";
import { requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";

/** The debt-aging screen: per-company sync state and every owing supplier's reminder plan for today. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const authResult = await requireAdminOrSuperUser(request);
  if (isAuthError(authResult)) return authResult;

  try {
    const overview = buildDebtOverview(await loadDebtOverviewData(), israelToday(), isIsraelWorkdayIso);
    return NextResponse.json({ success: true, data: overview });
  } catch (err) {
    return serverFail("debt_aging_overview_failed", requestId, err);
  }
}
