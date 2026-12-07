import { NextRequest, NextResponse } from "next/server";

import { setSupplierRemindersPaused } from "@/data-access/debt-aging";
import { isAuthError, requireAdminOrSuperUser } from "@/lib/api-middleware";
import { fail, invalidBody, requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";
import { debtSupplierPatchSchema } from "@/schemas/debt-aging";

/** Pauses or resumes payment reminders for one supplier (e.g. a disputed invoice). */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const authResult = await requireAdminOrSuperUser(request);
  if (isAuthError(authResult)) return authResult;

  const { id } = await params;
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = debtSupplierPatchSchema.safeParse(body);
  if (!parsed.success) return invalidBody(parsed.error);

  try {
    const found = await setSupplierRemindersPaused(id, parsed.data.paused);
    if (!found) return fail("הספק לא נמצא", 404);
    return NextResponse.json({ success: true, data: { id, paused: parsed.data.paused } });
  } catch (err) {
    return serverFail("debt_aging_supplier_update_failed", requestId, err);
  }
}
