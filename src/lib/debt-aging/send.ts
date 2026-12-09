import { claimReminder, finishReminder } from "@/data-access/debt-aging";
import { DebtReminderEmail } from "@/emails/debt-reminder";
import { renderTemplateWithFallback, sendDirectEmail } from "@/lib/email/service";

import { debtReplyTo, reminderGreeting } from "./contact";
import { debtCopy, formatIsraeliDate, formatShekels } from "./copy";
import type { SupplierPlan } from "./reminders";

export const DEBT_REMINDER_TEMPLATE_CODE = "debt_reminder";

export type ReminderSendOutcome = "sent" | "failed" | "already_claimed";

/** The template variables of one supplier's reminder. */
export function reminderVariables(plan: SupplierPlan): Record<string, string> {
  return {
    greeting: reminderGreeting(plan.contactName),
    supplier_name: plan.supplierName,
    due_date: formatIsraeliDate(plan.dueDate),
    oldest_date: formatIsraeliDate(plan.oldestOpenDate),
    debt_lines: plan.lines
      .map((l) => `${l.companyName}: ${formatShekels(l.openAmount)} (חשבונית פתוחה מ-${formatIsraeliDate(l.oldestOpenDate)})`)
      .join("\n"),
  };
}

export interface RenderedReminder {
  subject: string;
  html: string;
  text: string;
  replyTo: string[];
}

/** What the screen shows for "נוסח המייל": the rendered email plus where it goes. */
export interface DebtReminderPreview {
  supplierName: string;
  to: string | null;
  replyTo: string[];
  subject: string;
  html: string;
}

/** Exactly what a supplier's reminder carries. The send and the screen's preview both use it. */
export async function renderDebtReminder(plan: SupplierPlan): Promise<RenderedReminder> {
  const vars = reminderVariables(plan);
  const { html, text } = await renderTemplateWithFallback(DEBT_REMINDER_TEMPLATE_CODE, () => DebtReminderEmail(vars), vars);
  return { subject: debtCopy.emailSubject, html, text, replyTo: debtReplyTo(process.env.DEBT_REMINDER_REPLY_TO) };
}

/**
 * Sends one supplier's reminder for `today`. The log row is claimed first, so
 * a crash between claim and send leaves "sending" (counted as sent) rather
 * than risking a second email the same day.
 */
export async function sendDebtReminder(plan: SupplierPlan, today: string): Promise<ReminderSendOutcome> {
  if (!plan.email) return "failed";
  const claimId = await claimReminder({
    supplierId: plan.supplierId,
    sentOn: today,
    toEmail: plan.email,
    totalAmount: plan.totalOwed,
    oldestOpenDate: plan.oldestOpenDate,
    dueDate: plan.dueDate,
    details: plan.lines.map((l) => ({ companyName: l.companyName, amount: l.openAmount, oldestOpenDate: l.oldestOpenDate })),
  });
  if (!claimId) return "already_claimed";

  try {
    const { subject, html, text, replyTo } = await renderDebtReminder(plan);
    const result = await sendDirectEmail({
      to: plan.email,
      subject,
      html,
      text,
      replyTo,
      entityType: "debt_reminder",
      entityId: plan.supplierId,
      metadata: { supplierId: plan.supplierId, dueDate: plan.dueDate, totalOwed: plan.totalOwed },
    });
    await finishReminder(claimId, result.success ? "sent" : "failed", result.error);
    return result.success ? "sent" : "failed";
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await finishReminder(claimId, "failed", message.slice(0, 500));
    return "failed";
  }
}
