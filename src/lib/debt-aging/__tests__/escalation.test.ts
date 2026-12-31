import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/data-access/debt-aging", () => ({ countRemindersByDebt: vi.fn(), listEscalatedDebtKeys: vi.fn() }));
vi.mock("@/lib/email/service", () => ({ sendDirectEmail: vi.fn() }));

import { countRemindersByDebt, listEscalatedDebtKeys } from "@/data-access/debt-aging";
import { escalationRecipients } from "@/lib/debt-aging/contact";
import { escalateUnpaid } from "@/lib/debt-aging/escalate";
import { debtKey, escalatedKeysOf, selectEscalations } from "@/lib/debt-aging/escalation";
import type { SupplierPlan } from "@/lib/debt-aging/reminders";
import { sendDirectEmail } from "@/lib/email/service";

const today = "2026-12-31";
const plan = (over: Partial<SupplierPlan> = {}): SupplierPlan => ({
  supplierId: "s-1",
  supplierName: "אברהמי",
  email: "pay@example.com",
  contactName: null,
  status: "send",
  totalOwed: 28208,
  oldestOpenDate: "2026-09-30",
  dueDate: "2026-10-31",
  paymentDay: null,
  nextDate: today,
  lastSentOn: "2026-12-30",
  lines: [
    { companyId: "c-1", companyName: "מינה טומאי", remindersEnabled: true, openAmount: 28208, oldestOpenDate: "2026-09-30", syncedOn: today },
  ],
  ...over,
});
const key = debtKey(plan());
const sent = (n: number) => new Map([[key, n]]);

describe("selectEscalations", () => {
  it("reports a debt from the fifth reminder on, once", () => {
    expect(selectEscalations([plan()], sent(4), new Set(), today)).toEqual([]);
    expect(selectEscalations([plan()], sent(5), new Set(), today)).toEqual([{ plan: plan(), remindersSent: 5 }]);
    expect(selectEscalations([plan()], sent(9), new Set([key]), today)).toEqual([]);
  });

  it("starts over when the oldest open invoice changes", () => {
    const newer = plan({ oldestOpenDate: "2026-10-31" });
    expect(selectEscalations([newer], sent(5), new Set(), today)).toEqual([]);
  });

  it("skips paused suppliers and balances not pulled today", () => {
    const stale = plan({ lines: [{ ...plan().lines[0], syncedOn: "2026-12-30" }] });
    expect(selectEscalations([plan({ status: "paused" }), stale], sent(5), new Set(), today)).toEqual([]);
  });
});

describe("escalatedKeysOf", () => {
  it("reads the keys and ignores anything else", () => {
    expect(escalatedKeysOf({ debtKeys: [key, 7] })).toEqual([key]);
    expect([null, "x", {}, { debtKeys: "x" }].flatMap(escalatedKeysOf)).toEqual([]);
  });
});

describe("escalationRecipients", () => {
  it("drops invalid and repeated addresses", () => {
    expect(escalationRecipients("reut@example.com, nope, reut@example.com")).toEqual(["reut@example.com"]);
    expect(escalationRecipients(undefined)).toEqual([]);
  });
});

describe("escalateUnpaid", () => {
  beforeEach(() => {
    vi.stubEnv("DEBT_REMINDER_REPLY_TO", "suppliers@example.com");
    vi.stubEnv("DEBT_ESCALATION_TO", "reut@example.com");
    vi.mocked(countRemindersByDebt).mockResolvedValue(sent(5));
    vi.mocked(listEscalatedDebtKeys).mockResolvedValue(new Set());
    vi.mocked(sendDirectEmail).mockResolvedValue({ success: true } as Awaited<ReturnType<typeof sendDirectEmail>>);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("emails Reut the supplier, amount and count, and records the debt", async () => {
    expect(await escalateUnpaid([plan()], today)).toEqual(["אברהמי"]);
    const [mail] = vi.mocked(sendDirectEmail).mock.calls[0];
    expect(mail).toMatchObject({ to: "reut@example.com", metadata: { debtKeys: [key] } });
    expect(mail.html).toContain("אברהמי");
    expect(mail.text).toContain("₪28,208.00");
    expect(mail.text).toContain("30/12/2026");
  });

  it("reports nothing when the email fails or nobody is configured", async () => {
    vi.mocked(sendDirectEmail).mockResolvedValue({ success: false, error: "x" } as Awaited<ReturnType<typeof sendDirectEmail>>);
    expect(await escalateUnpaid([plan()], today)).toEqual([]);
    vi.mocked(sendDirectEmail).mockClear();
    vi.stubEnv("DEBT_ESCALATION_TO", "");
    expect(await escalateUnpaid([plan()], today)).toEqual([]);
    expect(sendDirectEmail).not.toHaveBeenCalled();
  });
});
