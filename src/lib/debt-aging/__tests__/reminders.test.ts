import { describe, expect, it } from "vitest";

import { matchDebtsToSuppliers } from "@/lib/debt-aging/match";
import { planSupplier, type DebtLine, type SupplierDebtInput } from "@/lib/debt-aging/reminders";

const everyDay = () => true;
const today = "2026-12-07";

const line = (over: Partial<DebtLine> = {}): DebtLine => ({
  companyId: "c-minna",
  companyName: "מינה טומאי",
  remindersEnabled: true,
  openAmount: 28208,
  oldestOpenDate: "2026-09-01",
  syncedOn: today,
  ...over,
});

const supplier = (over: Partial<SupplierDebtInput> = {}): SupplierDebtInput => ({
  supplierId: "s-1",
  supplierName: "אברהמי",
  email: "pay@example.com",
  contactName: "טל",
  paused: false,
  paymentDay: null,
  lastSentOn: null,
  lines: [line()],
  ...over,
});

describe("planSupplier", () => {
  it("returns null when nothing is owed, or only rounding dust", () => {
    expect(planSupplier(supplier({ lines: [line({ openAmount: -500 })] }), today, everyDay)).toBeNull();
    expect(planSupplier(supplier({ lines: [line({ openAmount: 4.2 })] }), today, everyDay)).toBeNull();
  });

  it("sends when overdue, enabled, fresh and addressed", () => {
    const plan = planSupplier(supplier(), today, everyDay);
    expect(plan).toMatchObject({ status: "send", totalOwed: 28208, dueDate: "2026-10-31" });
  });

  it("sums companies and takes the oldest open date for the due date", () => {
    const plan = planSupplier(
      supplier({
        lines: [
          line({ openAmount: 1000.1, oldestOpenDate: "2026-11-15" }),
          line({ companyId: "c-vini", companyName: "פט ויני", openAmount: 200.2, oldestOpenDate: "2026-10-20" }),
        ],
      }),
      today,
      everyDay
    );
    expect(plan).toMatchObject({ totalOwed: 1200.3, oldestOpenDate: "2026-10-20", dueDate: "2026-11-30" });
    expect(plan?.lines.map((l) => l.companyId)).toEqual(["c-minna", "c-vini"]);
  });

  it("emails only the companies whose reminders are on", () => {
    const plan = planSupplier(
      supplier({ lines: [line(), line({ companyId: "c-kk", remindersEnabled: false, openAmount: 999 })] }),
      today,
      everyDay
    );
    expect(plan?.totalOwed).toBe(28208);
    expect(plan?.lines).toHaveLength(1);
  });

  it("is a dry run while no company has reminders on", () => {
    const plan = planSupplier(supplier({ lines: [line({ remindersEnabled: false })] }), today, everyDay);
    expect(plan?.status).toBe("dry_run");
  });

  it("never sends on a snapshot not pulled today", () => {
    const plan = planSupplier(supplier({ lines: [line({ syncedOn: "2026-12-06" })] }), today, everyDay);
    expect(plan?.status).toBe("stale");
  });

  it("flags a missing email and a paused supplier", () => {
    expect(planSupplier(supplier({ email: null }), today, everyDay)?.status).toBe("no_email");
    expect(planSupplier(supplier({ paused: true }), today, everyDay)).toMatchObject({ status: "paused", nextDate: null });
  });

  it("passes the schedule's answer through when today is not a slot", () => {
    const plan = planSupplier(supplier({ lines: [line({ oldestOpenDate: "2026-11-10" })] }), today, everyDay);
    expect(plan).toMatchObject({ status: "not_due", dueDate: "2026-12-31", nextDate: "2026-12-31" });
  });
});

describe("planSupplier with a fixed payment day", () => {
  // Invoice 31/10 → שוטף+30 = 30/11; this supplier always pays on the 5th.
  /** The aging snapshot is always pulled the same morning the plan runs. */
  const planOn = (day: string, over: Partial<SupplierDebtInput> = {}) =>
    planSupplier(
      supplier({ paymentDay: 5, lines: [line({ oldestOpenDate: "2026-10-31", syncedOn: day })], ...over }),
      day,
      everyDay
    );

  it("does not email on the 1st or on the payment day itself", () => {
    expect(planOn("2026-12-01")).toMatchObject({ status: "not_due", nextDate: "2026-12-06" });
    expect(planOn("2026-12-05")).toMatchObject({ status: "not_due", nextDate: "2026-12-06" });
  });

  it("emails from the day after, and shows the payment day as the due date", () => {
    expect(planOn("2026-12-06")).toMatchObject({
      status: "send",
      dueDate: "2026-12-05",
      paymentDay: 5,
    });
  });

  it("without a payment day keeps שוטף+30 as day one", () => {
    expect(planOn("2026-11-30", { paymentDay: null })).toMatchObject({
      status: "send",
      dueDate: "2026-11-30",
    });
  });
});

describe("matchDebtsToSuppliers", () => {
  const debt = (accountKey: string) => ({ accountKey, openAmount: 1, oldestOpenDate: "2026-01-01", oldestReference: null });

  it("matches by the supplier card's Hashavshevet account key", () => {
    const out = matchDebtsToSuppliers([debt("אברהמי"), debt("זר")], [
      { id: "s-1", hashavshevetCode: " אברהמי " },
      { id: "s-2", hashavshevetCode: null },
    ]);
    expect(out.matched).toEqual([{ ...debt("אברהמי"), supplierId: "s-1" }]);
    expect(out.unmatched).toEqual(["זר"]);
  });

  it("skips an account two suppliers claim instead of double-counting it", () => {
    const out = matchDebtsToSuppliers([debt("דגי")], [
      { id: "s-1", hashavshevetCode: "דגי" },
      { id: "s-2", hashavshevetCode: "דגי" },
    ]);
    expect(out).toEqual({ matched: [], unmatched: [], ambiguous: ["דגי"] });
  });
});
