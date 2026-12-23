import { NextResponse, type NextRequest } from "next/server";

import { isAuthError, requirePnlViewer } from "@/lib/api-middleware";
import { requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";

/**
 * One gate for every /api/pnl/viewer route: an active view-only user, and a generic 500 with a request id.
 * What the user may read is checked by the data access, with this id and never one from the request.
 */
export async function withPnlViewer(request: NextRequest, event: string, handle: (userId: string) => Promise<NextResponse>): Promise<NextResponse> {
  const authResult = await requirePnlViewer(request);
  if (isAuthError(authResult)) return authResult;
  try {
    const response = await handle(authResult.user.id);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (err) {
    return serverFail(event, requestIdOf(request), err);
  }
}
