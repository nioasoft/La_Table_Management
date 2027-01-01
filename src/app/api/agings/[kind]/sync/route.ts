import { NextRequest, NextResponse } from "next/server";

import { agingSyncStore } from "@/data-access/agings";
import { unknownKind } from "@/lib/agings/route-guard";
import { syncAgings } from "@/lib/agings/sync";
import { isAgingKind } from "@/lib/agings/types";
import { isAuthError, requireAdminOrSuperUser } from "@/lib/api-middleware";
import { israelToday } from "@/lib/debt-aging/schedule";
import { copy } from "@/lib/hashavshevet/copy";
import { fail, invalidBody, requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";
import { agingSyncSchema } from "@/schemas/agings";

/** "סנכרן עכשיו" for one company. Pulls from Hashavshevet and never sends an email. */
export const maxDuration = 300;

export async function POST(request: NextRequest, { params }: { params: Promise<{ kind: string }> }): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const authResult = await requireAdminOrSuperUser(request);
  if (isAuthError(authResult)) return authResult;

  const { kind } = await params;
  if (!isAgingKind(kind)) return unknownKind();
  const parsed = agingSyncSchema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) return invalidBody(parsed.error);

  try {
    const [result] = await syncAgings(kind, agingSyncStore, { today: israelToday(), companyId: parsed.data.companyId });
    if (!result) return fail(copy.companyNotFound, 404);
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    return serverFail("aging_sync_failed", requestId, err);
  }
}
