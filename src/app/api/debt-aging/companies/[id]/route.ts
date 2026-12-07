import { NextRequest, NextResponse } from "next/server";

import { setCompanyRemindersEnabled } from "@/data-access/debt-aging";
import { isAuthError, requireSuperUser } from "@/lib/api-middleware";
import { fail, invalidBody, requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";
import { copy } from "@/lib/hashavshevet/copy";
import { debtCompanyPatchSchema } from "@/schemas/debt-aging";

/** Switches real supplier reminder emails on or off for one company. Super user only. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const authResult = await requireSuperUser(request);
  if (isAuthError(authResult)) return authResult;

  const { id } = await params;
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = debtCompanyPatchSchema.safeParse(body);
  if (!parsed.success) return invalidBody(parsed.error);

  try {
    const found = await setCompanyRemindersEnabled(id, parsed.data.remindersEnabled, authResult.user.id);
    if (!found) return fail(copy.companyNotFound, 404);
    console.info(
      JSON.stringify({
        event: "debt_aging.reminders_toggled",
        requestId,
        companyId: id,
        enabled: parsed.data.remindersEnabled,
        userId: authResult.user.id,
      })
    );
    return NextResponse.json({ success: true, data: { id, remindersEnabled: parsed.data.remindersEnabled } });
  } catch (err) {
    return serverFail("debt_aging_company_update_failed", requestId, err);
  }
}
