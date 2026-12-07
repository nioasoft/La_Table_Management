import { render } from "@react-email/components";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/data-access/debt-aging", () => ({ claimReminder: vi.fn(), finishReminder: vi.fn() }));
vi.mock("@/lib/email/service", () => ({ renderTemplateWithFallback: vi.fn(), sendDirectEmail: vi.fn() }));

import { DebtReminderEmail } from "@/emails/debt-reminder";
import { debtCopy } from "@/lib/debt-aging/copy";
import { reminderVariables } from "@/lib/debt-aging/send";
import type { SupplierPlan } from "@/lib/debt-aging/reminders";
import { emailTranslations } from "@/lib/translations/emails";

const plan: SupplierPlan = {
  supplierId: "s-1",
  supplierName: "אברהמי",
  email: "pay@example.com",
  contactName: "טל",
  status: "send",
  totalOwed: 29208.5,
  oldestOpenDate: "2026-09-01",
  dueDate: "2026-10-30",
  paymentDay: null,
  nextDate: "2026-12-07",
  lastSentOn: null,
  lines: [
    { companyId: "c-1", companyName: "מינה טומאי", remindersEnabled: true, openAmount: 28208, oldestOpenDate: "2026-09-01", syncedOn: "2026-12-07" },
    { companyId: "c-2", companyName: "פט ויני", remindersEnabled: true, openAmount: 1000.5, oldestOpenDate: "2026-10-31", syncedOn: "2026-12-07" },
  ],
};

const plainText = (p: SupplierPlan) => render(DebtReminderEmail(reminderVariables(p)), { plainText: true });

describe("debt reminder email", () => {
  it("shows dates in Israeli format and one line per company", async () => {
    const text = await plainText(plan);
    expect(text).toContain("01/09/2026");
    expect(text).toContain("30/10/2026");
    expect(text).toContain("מינה טומאי: ₪28,208.00 (חשבונית פתוחה מ-01/09/2026)");
    expect(text).toContain("פט ויני: ₪1,000.50");
  });

  it("greets the contact person, not the supplier, and plain שלום without one", async () => {
    expect(await plainText(plan)).toContain("שלום טל,");
    expect(await plainText(plan)).not.toContain("שלום אברהמי");
    expect(await plainText({ ...plan, contactName: null })).toContain("שלום,");
  });

  it("never shows a grand total, in the body or the subject", async () => {
    const text = await plainText(plan);
    expect(text).not.toContain("סה\"כ");
    expect(text).not.toContain("₪29,208.50");
    expect(debtCopy.emailSubject).not.toContain("₪");
  });

  it("does not call the open invoice 'the oldest'", async () => {
    expect(await plainText(plan)).not.toContain("הוותיקה");
  });

  it("invites a reply with the payment proof, so it drops the layout's do-not-reply notice", async () => {
    const text = await plainText(plan);
    expect(text).toContain("אפשר להשיב למייל הזה");
    expect(text).not.toContain(emailTranslations.layout.autoEmailNotice);
  });
});
