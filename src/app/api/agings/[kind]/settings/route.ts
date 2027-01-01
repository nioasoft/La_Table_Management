import { NextRequest, NextResponse } from "next/server";

import { updateReportSettings } from "@/data-access/agings";
import { parseAgingPatch, unknownKind } from "@/lib/agings/route-guard";
import { isAgingKind } from "@/lib/agings/types";
import { requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";
import { agingSettingsPatchSchema } from "@/schemas/agings";

/** When an internal report goes out, to whom, and the supplier rule. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ kind: string }> }): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const input = await parseAgingPatch(request, agingSettingsPatchSchema);
  if (input instanceof NextResponse) return input;

  const { kind } = await params;
  if (!isAgingKind(kind) || kind === "customers") return unknownKind();
  try {
    await updateReportSettings(kind, input.data, input.userId);
    return NextResponse.json({ success: true, data: { kind } });
  } catch (err) {
    return serverFail("aging_settings_update_failed", requestId, err);
  }
}
