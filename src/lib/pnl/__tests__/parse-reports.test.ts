import { describe, expect, it } from "vitest";

import { parseLedgerRows, parseTrialBalanceRows } from "@/lib/pnl/parse-reports";

import { balanceRow, ledgerRow } from "./fixtures";

describe("parseLedgerRows", () => {
  it("reads a movement and files it under the month of its value date, not its document date", () => {
    const [m] = parseLedgerRows([
      ledgerRow({ key: "חשמל", name: "הוצאות חשמל", docDate: "2026-12-15", valueDate: "2026-11-30", amount: -1200.5, docType: "הוצ", ref1: 2151, ref2: 7 }),
    ]);
    expect(m).toEqual({
      accountKey: "חשמל",
      accountName: "הוצאות חשמל",
      docType: "הוצ",
      docDate: "2026-12-15",
      valueDate: "2026-11-30",
      month: "2026-11",
      reference1: "2151",
      reference2: "7",
      details: "חשבונית",
      counterKey: null,
      counterName: null,
      amount: -1200.5,
      isYearClosing: false,
    });
  });

  it.each([
    ["חשבון נגדי", "שם חשבון נגדי"],
    ["מפתח חשבון נגדי", "שם נגדי "],
  ])("reads the counter account from the columns %s and %s", (key, name) => {
    const [m] = parseLedgerRows([{ ...ledgerRow({ key: "גז", valueDate: "2026-10-01", amount: -1 }), [name]: "ספק גז ", [key]: 3001 }]);
    expect(m).toMatchObject({ accountKey: "גז", counterKey: "3001", counterName: "ספק גז" });
  });

  it("leaves the counter account of a compound entry empty", () => {
    const [m] = parseLedgerRows([{ ...ledgerRow({ key: "גז", valueDate: "2026-10-01", amount: -1 }), "חשבון נגדי": "", "שם חשבון נגדי": null }]);
    expect(m).toMatchObject({ counterKey: null, counterName: null });
  });

  it("keeps the first day of a month in that month", () => {
    expect(parseLedgerRows([ledgerRow({ key: "גז", valueDate: "2026-10-01", amount: -1 })])[0].month).toBe("2026-10");
  });

  it("treats a zero or missing reference and blank details as absent", () => {
    const [m] = parseLedgerRows([ledgerRow({ key: "גז", valueDate: "2026-10-01", amount: -1, ref1: null, ref2: 0, details: "  " })]);
    expect(m).toMatchObject({ reference1: null, reference2: null, details: null });
  });

  it("marks the year-end closing entry that zeroes every account", () => {
    const rows = parseLedgerRows([
      ledgerRow({ key: "גז", valueDate: "2025-12-31", amount: 900, details: "יתרת סגירה" }),
      ledgerRow({ key: "גז", valueDate: "2025-12-31", amount: -5, details: "פקודות נוספות" }),
      ledgerRow({ key: "גז", valueDate: "2025-06-30", amount: -5, details: "יתרת סגירה" }),
    ]);
    expect(rows.map((r) => r.isYearClosing)).toEqual([true, false, false]);
  });

  it("accepts column names padded with spaces", () => {
    const row = Object.fromEntries(Object.entries(ledgerRow({ key: "גז", valueDate: "2026-10-01", amount: -1 })).map(([k, v]) => [` ${k} `, v]));
    expect(parseLedgerRows([row])).toHaveLength(1);
  });

  it("names the row and field when the report comes back in an unknown shape", () => {
    const bad = { ...ledgerRow({ key: "גז", valueDate: "2026-10-01", amount: -1 }), "סכום שקל": "12" };
    expect(() => parseLedgerRows([ledgerRow({ key: "גז", valueDate: "2026-10-01", amount: -1 }), bad])).toThrow(/כרטסת.*שורה 2.*סכום שקל/);
  });

  it("rejects a value date that is not a date", () => {
    const bad = { ...ledgerRow({ key: "גז", valueDate: "2026-10-01", amount: -1 }), "תאריך ערך": "01/10/2026" };
    expect(() => parseLedgerRows([bad])).toThrow(/תאריך ערך/);
  });
});

describe("parseTrialBalanceRows", () => {
  it("reads key, name, sort code and balance", () => {
    expect(parseTrialBalanceRows([balanceRow("שכד", 730, -5000, "שכר דירה")])).toEqual([
      { accountKey: "שכד", name: "שכר דירה", sortCode: 730, balance: -5000 },
    ]);
  });

  it("names the row and field when the report comes back in an unknown shape", () => {
    expect(() => parseTrialBalanceRows([{ ...balanceRow("א", 700, 1), "קוד מיון": null }])).toThrow(/מאזן.*שורה 1.*קוד מיון/);
  });
});
