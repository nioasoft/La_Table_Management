import { render } from "@react-email/components";

import { countRemindersByDebt, listEscalatedDebtKeys } from "@/data-access/debt-aging";
import { DebtEscalationEmail } from "@/emails/debt-escalation";
import { sendDirectEmail } from "@/lib/email/service";

import { escalationRecipients } from "./contact";
import { debtCopy, formatIsraeliDate, formatShekels } from "./copy";
import { DEBT_ESCALATION_ENTITY, debtKey, selectEscalations } from "./escalation";
import type { SupplierPlan } from "./reminders";

/** Emails Reut one list of the suppliers that ignored five reminders. Returns their names, or [] when nothing went out. */
export async function escalateUnpaid(plans: readonly SupplierPlan[], today: string): Promise<string[]> {
  const [sentByDebt, reported] = await Promise.all([
    countRemindersByDebt(plans.map((p) => p.supplierId)),
    listEscalatedDebtKeys(),
  ]);
  const escalations = selectEscalations(plans, sentByDebt, reported, today);
  if (escalations.length === 0) return [];

  const recipients = escalationRecipients(process.env.DEBT_REMINDER_REPLY_TO);
  if (recipients.length === 0) {
    console.error(JSON.stringify({ event: "debt_aging.escalation_no_recipient", suppliers: escalations.length }));
    return [];
  }

  const email = DebtEscalationEmail({
    suppliers: escalations.map(({ plan, remindersSent }) => ({
      name: plan.supplierName,
      amount: formatShekels(plan.totalOwed),
      oldestInvoice: formatIsraeliDate(plan.oldestOpenDate),
      remindersSent,
      lastSent: formatIsraeliDate(plan.lastSentOn),
    })),
  });
  const [html, text] = await Promise.all([render(email), render(email, { plainText: true })]);

  let delivered = false;
  for (const to of recipients) {
    const result = await sendDirectEmail({
      to,
      subject: debtCopy.escalationSubject(escalations.length),
      html,
      text,
      entityType: DEBT_ESCALATION_ENTITY,
      metadata: { debtKeys: escalations.map(({ plan }) => debtKey(plan)) },
    });
    delivered ||= result.success;
  }
  return delivered ? escalations.map(({ plan }) => plan.supplierName) : [];
}
