import { describe, expect, it } from "vitest";

import { manualAmountOf } from "@/lib/pnl/manual-amount";

describe("manualAmountOf", () => {
  it.each([
    ["final", "12,500", 3000, 12500],
    ["final", "-500", 3000, -500],
    ["add", "10,000 ₪", 3000.4, 13000.4],
    ["add", "10000", 0, 10000],
    ["add", "0.2", 0.1, 0.3],
    ["add", "100", -40, 60],
    ["subtract", "1000", 3000, 2000],
    ["subtract", "5000", 3000, -2000],
  ] as const)("%s %s on a ledger of %d is %d", (mode, text, ledger, expected) => {
    expect(manualAmountOf(mode, text, ledger)).toBe(expected);
  });

  it("is null when nothing was typed, so an empty field never saves the ledger as manual", () => {
    for (const mode of ["final", "add", "subtract"] as const) expect(manualAmountOf(mode, " ", 3000)).toBeNull();
  });

  it("refuses what is not an amount, and a sign that contradicts the choice", () => {
    expect(manualAmountOf("final", "אלף", 0)).toBeNaN();
    expect(manualAmountOf("add", "-100", 3000)).toBeNaN();
    expect(manualAmountOf("subtract", "abc", 3000)).toBeNaN();
  });
});
