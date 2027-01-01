import { NextRequest, NextResponse } from "next/server";

import { saveAccountSetting } from "@/data-access/agings";
import { parseAgingPatch, unknownKind } from "@/lib/agings/route-guard";
import { isAgingKind } from "@/lib/agings/types";
import { requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";
import { agingAccountPatchSchema } from "@/schemas/agings";

/** What the office sets for one Hashavshevet account. The key is in the body: it is free Hebrew text. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ kind: string }> }): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const input = await parseAgingPatch(request, agingAccountPatchSchema);
  if (input instanceof NextResponse) return input;

  const { kind } = await params;
  if (!isAgingKind(kind)) return unknownKind();
  const { companyId, accountKey, ...patch } = input.data;
  try {
    await saveAccountSetting(kind, companyId, accountKey, patch, input.userId);
    return NextResponse.json({ success: true, data: { companyId, accountKey } });
  } catch (err) {
    return serverFail("aging_account_update_failed", requestId, err);
  }
}
