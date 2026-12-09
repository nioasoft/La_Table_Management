import { describe, expect, it } from "vitest";

import { filterPlans } from "@/lib/debt-aging/filter";
import type { SupplierPlan } from "@/lib/debt-aging/reminders";

function plan(over: Partial<SupplierPlan>): SupplierPlan {
  return {
    supplierId: "s-1",
    supplierName: "אברהמי",
    email: "pay@example.com",
    contactName: "טל",
    status: "dry_run",
    totalOwed: 100,
    oldestOpenDate: "2026-09-30",
    dueDate: "2026-10-31",
    paymentDay: null,
    nextDate: null,
    lastSentOn: null,
    lines: [
      {
        companyId: "c-1",
        companyName: 'ש.מ מינה טומאי (ניהול מותג) בע"מ',
        remindersEnabled: false,
        openAmount: 100,
        oldestOpenDate: "2026-09-30",
        syncedOn: "2026-12-09",
      },
    ],
    ...over,
  };
}

const abrahami = plan({});
const pasta = plan({
  supplierId: "s-2",
  supplierName: "פרש פסטה בע״מ",
  email: "Billing@Pasta.co.il",
  contactName: null,
  lines: [{ ...abrahami.lines[0], companyId: "c-2", companyName: 'קינג קונג בע"מ' }],
});
const noEmail = plan({ supplierId: "s-3", supplierName: "דגי הקיבוצים", email: null, contactName: "רונית" });
const plans = [abrahami, pasta, noEmail];

const ids = (list: SupplierPlan[]) => list.map((p) => p.supplierId);

describe("filterPlans", () => {
  it("returns every plan, in the same order, for an empty or blank query", () => {
    expect(ids(filterPlans(plans, ""))).toEqual(["s-1", "s-2", "s-3"]);
    expect(ids(filterPlans(plans, "   "))).toEqual(["s-1", "s-2", "s-3"]);
  });

  it("matches part of the supplier name", () => {
    expect(ids(filterPlans(plans, "פסט"))).toEqual(["s-2"]);
  });

  it("matches the email regardless of case", () => {
    expect(ids(filterPlans(plans, "billing@pasta"))).toEqual(["s-2"]);
  });

  it("matches the contact name", () => {
    expect(ids(filterPlans(plans, "רונית"))).toEqual(["s-3"]);
  });

  it("matches a company the supplier owes", () => {
    expect(ids(filterPlans(plans, "קינג"))).toEqual(["s-2"]);
    expect(ids(filterPlans(plans, "מינה טומאי"))).toEqual(["s-1", "s-3"]);
  });

  it("treats Hebrew and ASCII quote marks alike, and ignores extra spaces", () => {
    expect(ids(filterPlans(plans, 'פרש  פסטה בע"מ'))).toEqual(["s-2"]);
    expect(ids(filterPlans(plans, "  אברהמי "))).toEqual(["s-1"]);
  });

  it("returns nothing when no field matches", () => {
    expect(filterPlans(plans, "תנובה")).toEqual([]);
  });
});
