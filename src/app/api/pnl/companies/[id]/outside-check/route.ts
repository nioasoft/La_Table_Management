import { NextRequest, NextResponse } from "next/server";

import { saveOutsideCheck } from "@/data-access/pnl";
import { invalidBody } from "@/lib/hashavshevet/route-helpers";
import { ok, withPnlCompany, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { pnlOutsideCheckSchema } from "@/schemas/pnl";

/** Ticks, or unticks, that a section of one month was checked in outside software. */
export async function PUT(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "edit", "pnl.outside_check_failed", async ({ company, userId }) => {
    const body = pnlOutsideCheckSchema.safeParse(await request.json().catch(() => undefined));
    if (!body.success) return invalidBody(body.error);
    await saveOutsideCheck(company.id, body.data, userId);
    return ok(body.data);
  });
}
