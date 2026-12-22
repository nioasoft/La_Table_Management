import { NextRequest, NextResponse } from "next/server";

import { loadMovements } from "@/data-access/pnl";
import { invalidBody } from "@/lib/hashavshevet/route-helpers";
import { ok, withPnlCompany, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { pnlMovementsQuerySchema } from "@/schemas/pnl";

/** The ledger movements behind one cell: an account in a month. */
export async function GET(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "view", "pnl.movements_failed", async ({ company }) => {
    const query = pnlMovementsQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) return invalidBody(query.error);
    return ok(await loadMovements(company.id, query.data.accountKey, query.data.month));
  });
}
