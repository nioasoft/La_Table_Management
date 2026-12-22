import { NextRequest, NextResponse } from "next/server";

import { saveCell } from "@/data-access/pnl";
import { fail, invalidBody } from "@/lib/hashavshevet/route-helpers";
import { pnlCopy } from "@/lib/pnl/copy";
import { ok, withPnlCompany, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { pnlCellSchema } from "@/schemas/pnl";

/** Saves a manual amount, "OK" or "not OK", or a note on one account's month. */
export async function PUT(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "edit", "pnl.cell_save_failed", async ({ company, userId, requestId }) => {
    const body = pnlCellSchema.safeParse(await request.json().catch(() => undefined));
    if (!body.success) return invalidBody(body.error);
    if (!(await saveCell(company.id, body.data, userId))) return fail(pnlCopy.settingNotFound, 404);
    const { month, manualAmount, checked, problem } = body.data;
    console.info(
      JSON.stringify({ event: "pnl.cell_saved", requestId, company: company.fileName, userId, month, manual: manualAmount !== null, checked, problem })
    );
    return ok(body.data);
  });
}
