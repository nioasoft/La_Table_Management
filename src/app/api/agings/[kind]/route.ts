import { NextRequest, NextResponse } from "next/server";

import { loadCustomers, loadIntercompany, loadSuppliers } from "@/lib/agings/overview";
import { unknownKind } from "@/lib/agings/route-guard";
import { isAgingKind, type AgingKind } from "@/lib/agings/types";
import { isAuthError, requireAdminOrSuperUser } from "@/lib/api-middleware";
import { isIsraelWorkdayIso, israelToday } from "@/lib/debt-aging/schedule";
import { requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";

const loaders: Record<AgingKind, (today: string) => Promise<unknown>> = {
  customers: (today) => loadCustomers(today, isIsraelWorkdayIso),
  suppliers: loadSuppliers,
  intercompany: loadIntercompany,
};

/** One aging screen: its companies, their last pull, and today's rows. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ kind: string }> }): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const authResult = await requireAdminOrSuperUser(request);
  if (isAuthError(authResult)) return authResult;

  const { kind } = await params;
  if (!isAgingKind(kind)) return unknownKind();
  try {
    return NextResponse.json({ success: true, data: await loaders[kind](israelToday()) });
  } catch (err) {
    return serverFail("aging_overview_failed", requestId, err);
  }
}
