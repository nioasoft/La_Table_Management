import { NextRequest, NextResponse } from "next/server";

import { loadDebtOverviewData } from "@/data-access/debt-aging";
import { isAuthError, requireAdminOrSuperUser } from "@/lib/api-middleware";
import { debtCopy } from "@/lib/debt-aging/copy";
import { buildDebtOverview } from "@/lib/debt-aging/overview";
import type { SupplierPlan } from "@/lib/debt-aging/reminders";
import { isIsraelWorkdayIso, israelToday } from "@/lib/debt-aging/schedule";
import { renderDebtReminder, type DebtReminderPreview, type RenderedReminder } from "@/lib/debt-aging/send";
import { fail, requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";

export interface PreviewDeps {
  loadPlans: () => Promise<SupplierPlan[]>;
  render: (plan: SupplierPlan) => Promise<RenderedReminder>;
}

const defaultDeps: PreviewDeps = {
  loadPlans: async () => buildDebtOverview(await loadDebtOverviewData(), israelToday(), isIsraelWorkdayIso).plans,
  render: renderDebtReminder,
};

/**
 * Today's reminder for one supplier, rendered by the same function the cron
 * sends with. The plan is rebuilt server-side; nothing from the client but the
 * id is trusted, and nothing is sent or logged.
 */
export async function handlePreview(supplierId: string, deps: PreviewDeps = defaultDeps): Promise<NextResponse> {
  const plan = (await deps.loadPlans()).find((p) => p.supplierId === supplierId);
  if (!plan) return fail(debtCopy.previewNotOwing, 404);

  const email = await deps.render(plan);
  const data: DebtReminderPreview = {
    supplierName: plan.supplierName,
    to: plan.email,
    replyTo: email.replyTo,
    subject: email.subject,
    html: email.html,
  };
  return NextResponse.json({ success: true, data });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const authResult = await requireAdminOrSuperUser(request);
  if (isAuthError(authResult)) return authResult;

  const { id } = await params;
  try {
    return await handlePreview(id);
  } catch (err) {
    return serverFail("debt_aging_preview_failed", requestId, err);
  }
}
