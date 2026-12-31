import { debtSyncStore, loadDebtOverviewData } from "@/data-access/debt-aging";

import { escalateUnpaid } from "./escalate";
import { buildDebtOverview } from "./overview";
import { isIsraelWorkdayIso, israelToday } from "./schedule";
import { sendDebtReminder } from "./send";
import { syncDebts, type CompanySyncResult } from "./sync";

export interface DebtRunSummary {
  today: string;
  dryRun: boolean;
  sync: CompanySyncResult[];
  suppliersOwing: number;
  /** Suppliers whose reminder is due today and would go out. */
  due: string[];
  sent: string[];
  failed: string[];
  /** Due, but held: reminders off for every company they owe. */
  heldDryRun: string[];
  /** Due, but held: the snapshot was not pulled today or the card has no email. */
  heldOther: string[];
  /** Still unpaid after five reminders, and reported to Reut in this run. */
  escalated: string[];
}

/** The daily job: pull every company's aging, then email the suppliers due today. */
export async function runDebtReminders({ dryRun }: { dryRun: boolean }): Promise<DebtRunSummary> {
  const today = israelToday();
  const sync = await syncDebts(debtSyncStore);
  const { plans } = buildDebtOverview(await loadDebtOverviewData(), today, isIsraelWorkdayIso);

  const summary: DebtRunSummary = {
    today,
    dryRun,
    sync,
    suppliersOwing: plans.length,
    due: plans.filter((p) => p.status === "send").map((p) => p.supplierName),
    sent: [],
    failed: [],
    heldDryRun: plans.filter((p) => p.status === "dry_run").map((p) => p.supplierName),
    heldOther: plans.filter((p) => p.status === "stale" || p.status === "no_email").map((p) => p.supplierName),
    escalated: [],
  };
  if (dryRun) return summary;

  // Before today's reminders go out, so "five reminders and still unpaid" gives the fifth one a day to work.
  if (isIsraelWorkdayIso(today)) {
    try {
      summary.escalated = await escalateUnpaid(plans, today);
    } catch (e) {
      // Never block the suppliers' reminders; the next run retries the alert.
      console.error(JSON.stringify({ event: "debt_aging.escalation_failed", error: String(e).slice(0, 200) }));
    }
  }

  for (const plan of plans.filter((p) => p.status === "send")) {
    const outcome = await sendDebtReminder(plan, today);
    if (outcome === "sent") summary.sent.push(plan.supplierName);
    else if (outcome === "failed") summary.failed.push(plan.supplierName);
  }
  return summary;
}
