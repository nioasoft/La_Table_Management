import type { ReactElement } from "react";
import { render } from "@react-email/components";

import { CustomerDebtReminderEmail } from "@/emails/customer-debt-reminder";
import { CustomerHandoverEmail } from "@/emails/customer-handover";
import { IntercompanyReportEmail } from "@/emails/intercompany-report";
import { SupplierAgingReportEmail } from "@/emails/supplier-aging-report";
import { debtReplyTo, reminderGreeting } from "@/lib/debt-aging/contact";
import { formatIsraeliDate, formatShekels, shortCompanyName } from "@/lib/debt-aging/copy";

import { agingCopy } from "./copy";
import type { CustomerPlan } from "./customers";
import { isPairReportable, type CompanyPair, type PairSide } from "./intercompany";
import type { IntercompanyOverview, SuppliersOverview } from "./overview";
import { isReportable } from "./suppliers";

/** One email, as it is sent and as the screen previews it. */
export interface AgingEmail {
  to: string[];
  cc: string[];
  replyTo: string[];
  subject: string;
  html: string;
  text: string;
}

async function renderBoth(email: ReactElement): Promise<Pick<AgingEmail, "html" | "text">> {
  const [html, text] = await Promise.all([render(email), render(email, { plainText: true })]);
  return { html, text };
}

/**
 * Customers' answers: the office mailbox plus CUSTOMER_REMINDER_REPLY_TO (comma
 * separated), for the bookkeeper who handles them. Separate from the commission
 * suppliers' DEBT_REMINDER_REPLY_TO.
 */
const customerReplyTo = (): string[] => debtReplyTo(process.env.CUSTOMER_REMINDER_REPLY_TO);

const officeReplyTo = (): string[] => debtReplyTo(process.env.DEBT_REMINDER_REPLY_TO);

export async function customerEmail(plan: CustomerPlan): Promise<AgingEmail> {
  const body = await renderBoth(
    CustomerDebtReminderEmail({
      greeting: reminderGreeting(plan.contactName),
      oldestDate: formatIsraeliDate(plan.oldestOpenDate),
      dueDate: formatIsraeliDate(plan.dueDate),
      lines: plan.lines.map(
        (l) => `${l.companyName}: ${formatShekels(l.openAmount)} (חשבונית פתוחה מ-${formatIsraeliDate(l.oldestOpenDate)})`
      ),
    })
  );
  return { to: plan.email ? [plan.email] : [], cc: [], replyTo: customerReplyTo(), subject: agingCopy.subjects.customer, ...body };
}

export async function handoverEmail(plans: readonly CustomerPlan[], to: string[]): Promise<AgingEmail> {
  const body = await renderBoth(
    CustomerHandoverEmail({
      customers: plans.map((p) => ({
        name: p.name,
        amount: formatShekels(p.totalOwed),
        oldestInvoice: formatIsraeliDate(p.oldestOpenDate),
        lastSent: formatIsraeliDate(p.lastSentOn),
      })),
    })
  );
  return { to, cc: [], replyTo: officeReplyTo(), subject: agingCopy.subjects.handover(plans.length), ...body };
}

/** One company's report, or null when it has nothing to report. */
export async function supplierEmail(
  overview: SuppliersOverview,
  companyId: string
): Promise<{ email: AgingEmail; itemCount: number } | null> {
  const company = overview.companies.find((c) => c.companyId === companyId);
  const rows = overview.rows.filter((r) => r.companyId === companyId && isReportable(r));
  if (!company || rows.length === 0) return null;
  const list = (status: "paid_no_invoice" | "late") =>
    rows
      .filter((r) => r.status === status)
      .map((r) => ({ name: r.accountName, amount: formatShekels(r.reportedAmount), oldest: formatIsraeliDate(r.oldestOpenDate) }));
  const body = await renderBoth(
    SupplierAgingReportEmail({
      companyName: company.nameHe,
      cutoff: formatIsraeliDate(overview.cutoff),
      paidNoInvoice: list("paid_no_invoice"),
      late: list("late"),
    })
  );
  const to = company.reportEmail ? [company.reportEmail] : [];
  return {
    email: {
      to,
      cc: overview.settings.cc.filter((a) => !to.includes(a)),
      replyTo: officeReplyTo(),
      subject: agingCopy.subjects.suppliers(shortCompanyName(company.nameHe)),
      ...body,
    },
    itemCount: rows.length,
  };
}

const balanceText = (balance: number): string => agingCopy.balanceText(balance, formatShekels(Math.abs(balance)));

function overdueLine(pair: CompanyPair) {
  const [a, b] = pair.sides;
  const [creditor, debtor]: [PairSide, PairSide] = a.balance > 0 ? [a, b] : [b, a];
  return {
    debtor: shortCompanyName(debtor.companyName),
    creditor: shortCompanyName(creditor.companyName),
    amount: formatShekels(Math.abs(creditor.balance)),
    days: pair.daysOpen,
  };
}

/** The alert over all companies, or null when nothing needs a look. */
export async function intercompanyEmail(
  overview: IntercompanyOverview
): Promise<{ email: AgingEmail; itemCount: number } | null> {
  const reportable = overview.pairs.filter(isPairReportable);
  if (reportable.length === 0) return null;
  const notCompared = overview.companies.filter((c) =>
    overview.pairs.some((p) => p.sides.some((s) => s.companyId === c.companyId && !s.syncedToday))
  );
  const unmapped = overview.accounts.filter((a) => !a.counterCompanyId).length;
  const notes = [
    ...(notCompared.length > 0
      ? [`החברות האלה לא סונכרנו היום, ולכן לא הושוו: ${notCompared.map((c) => shortCompanyName(c.nameHe)).join(", ")}.`]
      : []),
    ...(unmapped > 0 ? [`${agingCopy.intercompany.unmapped(unmapped)}, וייתכן שחלק מהפערים נובעים מזה.`] : []),
  ];
  const body = await renderBoth(
    IntercompanyReportEmail({
      mismatches: reportable
        .filter((p) => p.status === "mismatch")
        .map((p) => ({
          first: shortCompanyName(p.sides[0].companyName),
          firstBalance: balanceText(p.sides[0].balance),
          second: shortCompanyName(p.sides[1].companyName),
          secondBalance: balanceText(p.sides[1].balance),
          difference: formatShekels(Math.abs(p.difference)),
        })),
      overdue: reportable.filter((p) => p.status === "overdue").map(overdueLine),
      notes,
    })
  );
  return {
    email: {
      to: overview.settings.to,
      cc: overview.settings.cc.filter((a) => !overview.settings.to.includes(a)),
      replyTo: officeReplyTo(),
      subject: agingCopy.subjects.intercompany,
      ...body,
    },
    itemCount: reportable.length,
  };
}
