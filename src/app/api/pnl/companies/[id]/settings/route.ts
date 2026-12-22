import { NextRequest, NextResponse } from "next/server";

import { loadPnlSettings, saveAccountSetting, saveSortCodeSection } from "@/data-access/pnl";
import { fail, invalidBody } from "@/lib/hashavshevet/route-helpers";
import { pnlCopy } from "@/lib/pnl/copy";
import { ok, withPnlCompany, type CompanyRouteContext } from "@/lib/pnl/route-helpers";
import { pnlSettingsPatchSchema } from "@/schemas/pnl";

/** One company's sort code → section map, and its accounts' names and own sections. */
export async function GET(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "view", "pnl.settings_failed", async ({ company }) => ok(await loadPnlSettings(company.id)));
}

/** Saves one sort code's section, or one account's setting. */
export async function PATCH(request: NextRequest, context: CompanyRouteContext): Promise<NextResponse> {
  return withPnlCompany(request, context, "edit", "pnl.settings_save_failed", async ({ company, userId, requestId }) => {
    const body = pnlSettingsPatchSchema.safeParse(await request.json().catch(() => undefined));
    if (!body.success) return invalidBody(body.error);
    const saved =
      "sortCode" in body.data
        ? await saveSortCodeSection(company.id, body.data, userId)
        : await saveAccountSetting(company.id, body.data, userId);
    if (!saved) return fail(pnlCopy.settingNotFound, 404);
    console.info(
      JSON.stringify({ event: "pnl.setting_saved", requestId, company: company.fileName, userId, kind: "sortCode" in body.data ? "sort_code" : "account" })
    );
    return ok(body.data);
  });
}
