import { describe, expect, it } from "vitest";

import { formatAmount, formatExact, formatShare } from "@/lib/pnl/format";

describe("P&L number formats", () => {
  it("shows whole shekels, and a dash where nothing was posted", () => {
    expect(formatAmount(1234567.5)).toBe("1,234,568");
    expect(formatAmount(-900.4)).toBe("-900");
    expect(formatAmount(0)).toBe("–");
  });

  it("does not show a few agorot as a dash or as minus zero", () => {
    expect(formatAmount(0.3)).toBe("0");
    expect(formatAmount(-0.3)).toBe("0");
  });

  it("shows one decimal of percent, and nothing without revenue", () => {
    expect(formatShare(0.3527)).toBe("35.3%");
    expect(formatShare(-0.0004)).toBe("0.0%");
    expect(formatShare(null)).toBe("");
  });

  it("keeps agorot in the movements", () => {
    expect(formatExact(-1200.5)).toBe("-1,200.50");
  });
});
