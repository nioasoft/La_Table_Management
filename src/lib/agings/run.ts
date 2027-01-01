import {
  agingSyncStore,
  claimAgingReminder,
  claimReport,
  CUSTOMER_HANDOVER_ENTITY,
  finishAgingReminder,
  finishReport,
  lastReportDates,
  listHandedOverDebts,
} from "@/data-access/agings";
import { validAddresses } from "@/lib/debt-aging/contact";
import { isIsraelWorkdayIso, israelToday } from "@/lib/debt-aging/schedule";
import { sendDirectEmail } from "@/lib/email/service";

import { debtOf, selectHandovers, type CustomerPlan } from "./customers";
import { customerEmail, handoverEmail, intercompanyEmail, supplierEmail, type AgingEmail } from "./emails";
import { loadCustomers, loadIntercompany, loadSuppliers } from "./overview";
import { isReportDue } from "./report-schedule";
import { syncAgings, type AgingSyncResult } from "./sync";
import type { AgingKind, AgingReportKind } from "./types";

/**
 * sync — pull only.
 * dry  — pull, and say what would go out.
 * send — pull, then email whatever is due and switched on.
 */
export type AgingRunMode = "sync" | "dry" | "send";

export interface AgingRunSummary {
  kind: AgingKind;
  today: string;
  mode: AgingRunMode;
  sync: AgingSyncResult[];
  /** What is due today. In dry mode nothing of it was sent. */
  due: string[];
  sent: string[];
  failed: string[];
  /** Due, but kept back: switched off, no address, or not pulled today. */
  held: string[];
  /** Customers reported to Reut after their fifth email. */
  handedOver: string[];
}

type Outcome = "sent" | "failed" | "already_claimed";

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 500);

async function deliver(
  email: AgingEmail,
  entity: { entityType: string; entityId?: string; metadata: Record<string, unknown> }
): Promise<{ success: boolean; error?: string }> {
  const [first, ...others] = email.to;
  if (!first) return { success: false, error: "no recipient" };
  return sendDirectEmail({
    to: first,
    cc: [...others, ...email.cc],
    subject: email.subject,
    html: email.html,
    text: email.text,
    replyTo: email.replyTo,
    ...entity,
  });
}

/** Claims first: a crash in between leaves "sending", which counts as sent, rather than a second email. */
async function sendCustomer(plan: CustomerPlan, today: string): Promise<Outcome> {
  if (!plan.email) return "failed";
  const claimId = await claimAgingReminder({
    partyKey: plan.partyKey,
    sentOn: today,
    toEmail: plan.email,
    totalAmount: plan.totalOwed,
    oldestOpenDate: plan.oldestOpenDate,
    dueDate: plan.dueDate,
    details: plan.lines.map((l) => ({ companyName: l.companyName, amount: l.openAmount, oldestOpenDate: l.oldestOpenDate })),
  });
  if (!claimId) return "already_claimed";
  try {
    const result = await deliver(await customerEmail(plan), {
      entityType: "customer_debt_reminder",
      entityId: plan.clientId ?? undefined,
      metadata: { partyKey: plan.partyKey, dueDate: plan.dueDate, totalOwed: plan.totalOwed },
    });
    await finishAgingReminder(claimId, result.success ? "sent" : "failed", result.error);
    return result.success ? "sent" : "failed";
  } catch (e) {
    await finishAgingReminder(claimId, "failed", errorText(e));
    return "failed";
  }
}

async function handOver(plans: readonly CustomerPlan[], today: string): Promise<string[]> {
  const handovers = selectHandovers(plans, await listHandedOverDebts(), today);
  if (handovers.length === 0) return [];
  const to = validAddresses(process.env.DEBT_ESCALATION_TO);
  if (to.length === 0) {
    console.error(JSON.stringify({ event: "agings.handover_no_recipient", customers: handovers.length }));
    return [];
  }
  const result = await deliver(await handoverEmail(handovers, to), {
    entityType: CUSTOMER_HANDOVER_ENTITY,
    metadata: { debtKeys: handovers.map(debtOf) },
  });
  return result.success ? handovers.map((p) => p.name) : [];
}

async function runCustomers(summary: AgingRunSummary): Promise<void> {
  const { today, mode } = summary;
  const { plans } = await loadCustomers(today, isIsraelWorkdayIso);
  const due = plans.filter((p) => p.status === "send");
  summary.due = due.map((p) => p.name);
  summary.held = plans.filter((p) => ["dry_run", "stale", "no_email"].includes(p.status)).map((p) => p.name);
  if (mode !== "send") return;

  if (isIsraelWorkdayIso(today)) {
    try {
      summary.handedOver = await handOver(plans, today);
    } catch (e) {
      // Never block the customers' emails; the next run retries the alert.
      console.error(JSON.stringify({ event: "agings.handover_failed", error: e instanceof Error ? e.name : typeof e }));
    }
  }
  for (const plan of due) {
    const outcome = await sendCustomer(plan, today);
    if (outcome === "sent") summary.sent.push(plan.name);
    else if (outcome === "failed") summary.failed.push(plan.name);
  }
}

interface DueReport {
  scope: string;
  label: string;
  /** Switched on, and built only from data pulled today. */
  ready: boolean;
  built: { email: AgingEmail; itemCount: number };
}

async function sendReport(kind: AgingReportKind, report: DueReport, today: string): Promise<Outcome> {
  const { email, itemCount } = report.built;
  const claimId = await claimReport({ kind, scope: report.scope, sentOn: today, toEmail: email.to.join(", "), itemCount });
  if (!claimId) return "already_claimed";
  try {
    const result = await deliver(email, { entityType: `aging_report_${kind}`, entityId: report.scope, metadata: { itemCount } });
    await finishReport(claimId, result.success ? "sent" : "failed", result.error);
    return result.success ? "sent" : "failed";
  } catch (e) {
    await finishReport(claimId, "failed", errorText(e));
    return "failed";
  }
}

async function supplierReports(today: string): Promise<{ monthDay: number; reports: DueReport[] }> {
  const overview = await loadSuppliers(today);
  const reports: DueReport[] = [];
  for (const company of overview.companies) {
    const built = await supplierEmail(overview, company.companyId);
    if (!built) continue;
    const fresh = company.syncedAt !== null && israelToday(company.syncedAt) === today;
    reports.push({ scope: company.companyId, label: company.nameHe, ready: company.sendingEnabled && fresh, built });
  }
  return { monthDay: overview.settings.monthDay, reports };
}

async function intercompanyReports(today: string): Promise<{ monthDay: number; reports: DueReport[] }> {
  const overview = await loadIntercompany(today);
  const built = await intercompanyEmail(overview);
  // Pairs that were not pulled today are already left out of the email.
  const reports = built ? [{ scope: "all", label: "בין-חברתי", ready: overview.settings.sendingEnabled, built }] : [];
  return { monthDay: overview.settings.monthDay, reports };
}

async function runReports(kind: AgingReportKind, summary: AgingRunSummary): Promise<void> {
  const { today, mode } = summary;
  const [{ monthDay, reports }, lastSent] = await Promise.all([
    kind === "suppliers" ? supplierReports(today) : intercompanyReports(today),
    lastReportDates(kind),
  ]);
  for (const report of reports) {
    if (!isReportDue(today, monthDay, lastSent.get(report.scope) ?? null, isIsraelWorkdayIso)) continue;
    if (!report.ready || report.built.email.to.length === 0) {
      summary.held.push(report.label);
      continue;
    }
    summary.due.push(report.label);
    if (mode !== "send") continue;
    const outcome = await sendReport(kind, report, today);
    if (outcome === "sent") summary.sent.push(report.label);
    else if (outcome === "failed") summary.failed.push(report.label);
  }
}

/** The daily job of one aging. */
export async function runAging(kind: AgingKind, mode: AgingRunMode): Promise<AgingRunSummary> {
  const today = israelToday();
  const sync = await syncAgings(kind, agingSyncStore, { today });
  const summary: AgingRunSummary = { kind, today, mode, sync, due: [], sent: [], failed: [], held: [], handedOver: [] };
  if (mode === "sync") return summary;
  if (kind === "customers") await runCustomers(summary);
  else await runReports(kind, summary);
  return summary;
}
