import { render } from "@react-email/components";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/data-access/debt-aging", () => ({ claimReminder: vi.fn(), finishReminder: vi.fn() }));
vi.mock("@/lib/email/service", () => ({ renderTemplateWithFallback: vi.fn(), sendDirectEmail: vi.fn() }));

import { claimReminder, finishReminder } from "@/data-access/debt-aging";
import { debtCopy } from "@/lib/debt-aging/copy";
import type { SupplierPlan } from "@/lib/debt-aging/reminders";
import { renderDebtReminder, sendDebtReminder } from "@/lib/debt-aging/send";
import { renderTemplateWithFallback, sendDirectEmail } from "@/lib/email/service";

const plan: SupplierPlan = {
  supplierId: "s-1",
  supplierName: "אברהמי",
  email: "pay@example.com",
  contactName: "טל",
  status: "send",
  totalOwed: 28208,
  oldestOpenDate: "2026-09-30",
  dueDate: "2026-10-31",
  paymentDay: null,
  nextDate: "2026-12-09",
  lastSentOn: null,
  lines: [
    { companyId: "c-1", companyName: "מינה טומאי", remindersEnabled: true, openAmount: 28208, oldestOpenDate: "2026-09-30", syncedOn: "2026-12-09" },
  ],
};

beforeEach(() => {
  vi.stubEnv("DEBT_REMINDER_REPLY_TO", "reut@example.com");
  // No DB template: the React Email component is what renders, as in production today.
  vi.mocked(renderTemplateWithFallback).mockImplementation(async (_code, component) => ({
    html: await render(component()),
    text: await render(component(), { plainText: true }),
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("renderDebtReminder", () => {
  it("renders the subject, body and Reply-To a supplier gets", async () => {
    const email = await renderDebtReminder(plan);
    expect(email.subject).toBe(debtCopy.emailSubject);
    expect(email.replyTo).toEqual(["office@latable.co.il", "reut@example.com"]);
    expect(email.html).toContain("שלום טל,");
    expect(email.html).toContain("31/10/2026");
    expect(email.text).toContain("מינה טומאי: ₪28,208.00");
  });
});

describe("sendDebtReminder", () => {
  it("sends exactly what the preview shows", async () => {
    vi.mocked(claimReminder).mockResolvedValue("claim-1");
    vi.mocked(finishReminder).mockResolvedValue(undefined);
    vi.mocked(sendDirectEmail).mockResolvedValue({ success: true } as Awaited<ReturnType<typeof sendDirectEmail>>);

    const preview = await renderDebtReminder(plan);
    expect(await sendDebtReminder(plan, "2026-12-09")).toBe("sent");

    const sent = vi.mocked(sendDirectEmail).mock.calls[0][0];
    expect(sent).toMatchObject({
      to: "pay@example.com",
      subject: preview.subject,
      html: preview.html,
      text: preview.text,
      replyTo: preview.replyTo,
    });
  });
});
