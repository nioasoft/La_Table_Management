import { NextRequest, NextResponse } from "next/server";

import { debtSyncStore } from "@/data-access/debt-aging";
import { isAuthError, requireAdminOrSuperUser } from "@/lib/api-middleware";
import { syncDebts } from "@/lib/debt-aging/sync";
import { requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";

/** "סנכרן עכשיו": pulls the aging reports now. Never sends an email — only the daily cron does. */
export const maxDuration = 300;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const authResult = await requireAdminOrSuperUser(request);
  if (isAuthError(authResult)) return authResult;

  try {
    const results = await syncDebts(debtSyncStore);
    console.info(
      JSON.stringify({
        event: "debt_aging.manual_sync",
        requestId,
        userId: authResult.user.id,
        results: results.map((r) => ({ company: r.companyId, kind: r.kind })),
      })
    );
    return NextResponse.json({ success: true, data: { results } });
  } catch (err) {
    return serverFail("debt_aging_sync_failed", requestId, err);
  }
}
