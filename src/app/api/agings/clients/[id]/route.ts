import { NextRequest, NextResponse } from "next/server";

import { getClientPaymentEmail, saveClientSetting } from "@/data-access/agings";
import { parseAgingPatch } from "@/lib/agings/route-guard";
import { isAuthError, requireAdminOrSuperUser } from "@/lib/api-middleware";
import { requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";
import { agingClientPatchSchema } from "@/schemas/agings";

/** For the client card: the address its payment reminders go to. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const authResult = await requireAdminOrSuperUser(request);
  if (isAuthError(authResult)) return authResult;

  const { id } = await params;
  try {
    return NextResponse.json({ success: true, data: { paymentEmail: await getClientPaymentEmail(id) } });
  } catch (err) {
    return serverFail("aging_client_read_failed", requestId, err);
  }
}

/** A client card's collection fields: bookkeeping address, terms, and pause. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const input = await parseAgingPatch(request, agingClientPatchSchema);
  if (input instanceof NextResponse) return input;

  const { id } = await params;
  try {
    await saveClientSetting(id, input.data, input.userId);
    return NextResponse.json({ success: true, data: { id } });
  } catch (err) {
    return serverFail("aging_client_update_failed", requestId, err);
  }
}
