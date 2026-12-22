import { NextRequest, NextResponse } from "next/server";

import { getPnlPermission, isAuthError, requireAuth } from "@/lib/api-middleware";
import { requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";

/** What the signed-in user may do in the P&L module. The screens use it; every other route checks for itself. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authResult = await requireAuth(request);
  if (isAuthError(authResult)) return authResult;
  try {
    return NextResponse.json({ success: true, data: await getPnlPermission(authResult.user.id) });
  } catch (err) {
    return serverFail("pnl.access_failed", requestIdOf(request), err);
  }
}
