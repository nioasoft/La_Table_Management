import { describe, expect, it } from "vitest";

import { parseAgingRows } from "@/lib/debt-aging/parse-aging";

/** Shaped like the real smminna reply of 2026-12-06 (keys keep Hashavshevet's leading spaces). */
const row = (account: string, open: number, date: string, ref: number | null = 11809) => ({
  " חשבון": account,
  " תנועה": 60692,
  מנה: 9999,
  'ס"ת': "הכנ",
  "חן נגדי": "עמלות רשת 02.26",
  "אסמ-1": ref,
  "אסמ-2": 13,
  תאריך: `${date}T00:00:00.000Z`,
  "ת.ערך": `${date}T00:00:00.000Z`,
  "סכום פתוח": open,
  "סכום בתנועה": open,
});

describe("parseAgingRows", () => {
  it("turns Hashavshevet's debit-negative amount into owed-positive, rounded to agorot", () => {
    const [r] = parseAgingRows([row("אברהמי", -28208.004, "2026-09-01")]);
    expect(r).toEqual({ accountKey: "אברהמי", openAmount: 28208, oldestOpenDate: "2026-09-01", oldestReference: "11809" });
  });

  it("keeps a credit balance as a negative amount (the supplier overpaid)", () => {
    expect(parseAgingRows([row("ביג", 11800, "2026-05-28")])[0].openAmount).toBe(-11800);
  });

  it("drops zero balances, including float dust", () => {
    expect(parseAgingRows([row("ביג", 0, "2025-12-01"), row("הוצ מותג", -0.0000001, "2025-01-01")])).toEqual([]);
  });

  it("takes the calendar date from the string, never through a timezone", () => {
    expect(parseAgingRows([row("מקטי", -1, "2026-10-31")])[0].oldestOpenDate).toBe("2026-10-31");
  });

  it("trims the account key and keeps a missing reference as null", () => {
    expect(parseAgingRows([row("  נספרסו ", -3941, "2026-10-31", null)])[0]).toMatchObject({
      accountKey: "נספרסו",
      oldestReference: null,
    });
  });

  it("rejects a reply whose columns changed instead of guessing", () => {
    expect(() => parseAgingRows([{ account: "x", amount: 1 }])).toThrow(/גיול/);
  });
});
