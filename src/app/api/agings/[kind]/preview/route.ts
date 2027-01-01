import { NextRequest, NextResponse } from "next/server";

import { agingCopy } from "@/lib/agings/copy";
import { customerEmail, intercompanyEmail, supplierEmail, type AgingEmail } from "@/lib/agings/emails";
import { loadCustomers, loadIntercompany, loadSuppliers } from "@/lib/agings/overview";
import { unknownKind } from "@/lib/agings/route-guard";
import { isAgingKind, type AgingKind } from "@/lib/agings/types";
import { isAuthError, requireAdminOrSuperUser } from "@/lib/api-middleware";
import { isIsraelWorkdayIso, israelToday } from "@/lib/debt-aging/schedule";
import { fail, requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";

async function build(kind: AgingKind, id: string): Promise<AgingEmail | null> {
  const today = israelToday();
  if (kind === "customers") {
    const plan = (await loadCustomers(today, isIsraelWorkdayIso)).plans.find((p) => p.partyKey === id);
    return plan ? customerEmail(plan) : null;
  }
  if (kind === "suppliers") return (await supplierEmail(await loadSuppliers(today), id))?.email ?? null;
  return (await intercompanyEmail(await loadIntercompany(today)))?.email ?? null;
}

/**
 * The email as the daily run would send it, built by the same functions.
 * `id` = the customer's party key or the supplier report's company; nothing is sent or logged.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ kind: string }> }): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const authResult = await requireAdminOrSuperUser(request);
  if (isAuthError(authResult)) return authResult;

  const { kind } = await params;
  if (!isAgingKind(kind)) return unknownKind();
  try {
    const email = await build(kind, new URL(request.url).searchParams.get("id") ?? "");
    if (!email) return fail(agingCopy.previewNothing, 404);
    return NextResponse.json({ success: true, data: email });
  } catch (err) {
    return serverFail("aging_preview_failed", requestId, err);
  }
}
