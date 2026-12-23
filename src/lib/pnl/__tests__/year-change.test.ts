import { describe, expect, it } from "vitest";

import { formatChange } from "../format";
import { reportColumns, type ReportView } from "../months";
import { yearChange } from "../year-change";

const change = (now: number, lastYear: number, view: Partial<ReportView> = {}) => {
  const columns = reportColumns("2026-11", { span: "2", lastYear: true, ytd: true, ...view }).map((c) => ({ ...c, hasData: true }));
  const amounts: Record<string, number> = { "2026-11": now, "prev-year": lastYear };
  return yearChange({ columns, month: "2026-11" }, columns.map((c) => ({ amount: amounts[c.key] ?? 777, share: null })));
};

describe("yearChange", () => {
  it("compares the report month with the same month last year", () => {
    expect(change(112, 100)).toBeCloseTo(0.12);
    expect(change(80, 100)).toBeCloseTo(-0.2);
    expect(change(-50, 100)).toBeCloseTo(-1.5);
  });

  it("says nothing without two amounts, or from a loss", () => {
    expect(change(100, 0)).toBeNull();
    expect(change(0, 100)).toBeNull();
    expect(change(100, -40)).toBeNull();
  });

  it("says nothing when last year is not shown", () => {
    expect(change(112, 100, { lastYear: false })).toBeNull();
  });
});

describe("formatChange", () => {
  it("points up or down, and nowhere when it rounds to zero", () => {
    expect(formatChange(0.1234)).toBe("↑ 12.3%");
    expect(formatChange(-0.2)).toBe("↓ 20.0%");
    expect(formatChange(-0.0001)).toBe("0.0%");
    expect(formatChange(null)).toBe("");
  });
});
