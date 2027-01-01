import { NextRequest, NextResponse } from "next/server";

import { updateAgingCompany } from "@/data-access/agings";
import { parseAgingPatch, unknownKind } from "@/lib/agings/route-guard";
import { isAgingKind } from "@/lib/agings/types";
import { copy } from "@/lib/hashavshevet/copy";
import { fail, requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";
import { agingCompanyPatchSchema } from "@/schemas/agings";

/** One company in one aging: its sending switch and its bookkeeper's address. */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ kind: string; id: string }> }
): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const input = await parseAgingPatch(request, agingCompanyPatchSchema);
  if (input instanceof NextResponse) return input;

  const { kind, id } = await params;
  if (!isAgingKind(kind)) return unknownKind();
  try {
    if (!(await updateAgingCompany(kind, id, input.data, input.userId))) return fail(copy.companyNotFound, 404);
    if (input.data.sendingEnabled !== undefined) {
      console.info(
        JSON.stringify({ event: "agings.sending_toggled", requestId, kind, companyId: id, enabled: input.data.sendingEnabled, userId: input.userId })
      );
    }
    return NextResponse.json({ success: true, data: { id } });
  } catch (err) {
    return serverFail("aging_company_update_failed", requestId, err);
  }
}
