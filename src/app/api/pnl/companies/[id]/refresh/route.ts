import { NextRequest, NextResponse } from "next/server";

import { pnlRefreshStore } from "@/data-access/pnl";
import { fail, invalidBody } from "@/lib/hashavshevet/route-helpers";
import { pnlCopy } from "@/lib/pnl/copy";
import { yearOf } from "@/lib/pnl/months";
import { refreshCompany } from "@/lib/pnl/refresh";
import { ok, withPnlCompany, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { pnlRefreshSchema } from "@/schemas/pnl";

/** "רענן": re-reads one company's ledger from Hashavshevet. Reads only; nothing is ever written there. */
export const maxDuration = 300;

export async function POST(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "edit", "pnl.refresh_route_failed", async ({ company, userId, requestId }) => {
    const body = pnlRefreshSchema.safeParse(await request.json().catch(() => undefined));
    if (!body.success) return invalidBody(body.error);

    const startedAt = Date.now();
    const year = yearOf(body.data.month);
    const result = await refreshCompany(pnlRefreshStore, { companyId: company.id, year, userId });
    console.info(
      JSON.stringify({
        event: "pnl.refresh",
        requestId,
        company: company.fileName,
        userId,
        year,
        kind: result.kind,
        movements: result.kind === "ok" ? result.movements : undefined,
        durationMs: Date.now() - startedAt,
      })
    );
    if (result.kind === "busy") return fail(pnlCopy.refreshBusy, 409);
    if (result.kind === "not_found") return fail(pnlCopy.companyNotFound, 404);
    if (result.kind === "failed") return fail(result.message, 502);
    return ok({ movements: result.movements, accounts: result.accounts, summary: result.summary });
  });
}
