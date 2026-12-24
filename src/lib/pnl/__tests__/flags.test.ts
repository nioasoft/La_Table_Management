import { describe, expect, it } from "vitest";

import { flagOf, HISTORY_MONTHS, isWaterAccount } from "../flags";

/** A bill in each of these months ago, nothing in the others. */
const billed = (...monthsAgo: number[]) => Array.from({ length: HISTORY_MONTHS }, (_, i) => (monthsAgo.includes(i + 1) ? -200_000 : 0));
const waterFlag = (history: number[], amount = 0) => flagOf(amount, history, { expense: true, water: true });

describe("water, billed every second month", () => {
  it("is missing in every empty month, also the one right after a bill", () => {
    expect(waterFlag(billed(1, 3, 5, 7))).toBe("missing");
    expect(waterFlag(billed(2, 4, 6, 8))).toBe("missing");
  });

  it("is missing in a new branch with one bill so far", () => {
    expect(waterFlag(billed(1))).toBe("missing");
    expect(waterFlag(billed(3))).toBe("missing");
  });

  it("is not expected where it never came or stopped", () => {
    expect(waterFlag(billed())).toBeNull();
    expect(waterFlag(billed(4, 6, 8, 10))).toBeNull();
  });

  it("leaves other accounts on their own rhythm", () => {
    expect(flagOf(0, billed(1, 3, 5, 7), { expense: true, water: false })).toBeNull();
  });
});

describe("isWaterAccount", () => {
  it("knows the account by the whole word", () => {
    expect(["מים", "הוצאות מים"].every(isWaterAccount)).toBe(true);
    expect(["תשלומים", "קנסות ותשלומים", "חשמל"].some(isWaterAccount)).toBe(false);
  });
});
