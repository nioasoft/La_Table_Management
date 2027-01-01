import { describe, it, expect } from "vitest";
import {
  changedMonths,
  changedSupplierIds,
  getAmountForPeriod,
  groupIntoConsecutiveRuns,
  trustedSupplierId,
} from "../monthly-breakdown";
import type { MonthlyBreakdown } from "../types";

const entry = (
  supplierName: string,
  amount: number,
  supplierId: string | null = null
) => ({ supplierId, supplierName, amount, transactionCount: 1 });

const q1: MonthlyBreakdown = {
  "2026-01": [entry("מקאטי", 1000, "sup-1"), entry("גרינטי", 500, "sup-2")],
  "2026-02": [entry("מקאטי", 2000, "sup-1")],
  "2026-03": [entry("מקאטי", 3000, "sup-1")],
};

describe("changedMonths", () => {
  it("returns nothing when a cumulative file repeats stored data", () => {
    // Entry order flips between files (buildMonthlyBreakdown sorts by amount) —
    // must not count as a change.
    const reordered: MonthlyBreakdown = {
      ...q1,
      "2026-01": [entry("גרינטי", 500, "sup-2"), entry("מקאטי", 1000, "sup-1")],
    };
    expect(changedMonths(q1, reordered)).toEqual([]);
  });

  it("returns only the new months of a Q2 upload", () => {
    const withQ2: MonthlyBreakdown = {
      ...q1,
      "2026-04": [entry("מקאטי", 4000, "sup-1")],
      "2026-05": [entry("מקאטי", 5000, "sup-1")],
    };
    expect(changedMonths(q1, withQ2)).toEqual(["2026-04", "2026-05"]);
  });

  it("catches an amount that changed in an already-stored month", () => {
    const corrected: MonthlyBreakdown = {
      ...q1,
      "2026-02": [entry("מקאטי", 2222, "sup-1")],
    };
    expect(changedMonths(q1, corrected)).toEqual(["2026-02"]);
  });

  it("counts a supplierId resolving from null as a change", () => {
    const unresolved: MonthlyBreakdown = {
      "2026-01": [entry("מקאטי", 1000, null)],
    };
    const resolved: MonthlyBreakdown = {
      "2026-01": [entry("מקאטי", 1000, "sup-1")],
    };
    expect(changedMonths(unresolved, resolved)).toEqual(["2026-01"]);
  });

  it("treats a first-ever upload as all-changed", () => {
    expect(changedMonths(undefined, q1)).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
    ]);
  });
});

describe("groupIntoConsecutiveRuns", () => {
  it("keeps a gap apart so Jan+Jul don't drag Feb–Jun along", () => {
    expect(groupIntoConsecutiveRuns(["2026-01", "2026-07"])).toEqual([
      ["2026-01", "2026-01"],
      ["2026-07", "2026-07"],
    ]);
  });

  it("merges consecutive months, across a year boundary", () => {
    expect(
      groupIntoConsecutiveRuns(["2025-11", "2025-12", "2026-01", "2026-04"])
    ).toEqual([
      ["2025-11", "2026-01"],
      ["2026-04", "2026-04"],
    ]);
  });

  it("returns nothing for no months", () => {
    expect(groupIntoConsecutiveRuns([])).toEqual([]);
  });
});

describe("trustedSupplierId", () => {
  const m = (confidence: number, matchType: string, matchedSupplierId: string | null = "sup-1") => ({
    matchedSupplierId,
    confidence,
    matchType,
  });

  it("keeps exact and manual matches", () => {
    expect(trustedSupplierId(m(1, "exact_alias"))).toBe("sup-1");
    expect(trustedSupplierId(m(1, "manual"))).toBe("sup-1");
  });

  it("drops anything below 100% — even a 96% suggestion", () => {
    expect(trustedSupplierId(m(0.96, "fuzzy_alias"))).toBeNull();
    expect(trustedSupplierId(m(0.61, "fuzzy_name"))).toBeNull();
  });

  it("returns null when nothing is matched", () => {
    expect(trustedSupplierId(m(1, "blacklisted", null))).toBeNull();
  });
});

describe("changedSupplierIds", () => {
  const JAN = ["2026-01"];
  const jan = (...entries: MonthlyBreakdown[string]): MonthlyBreakdown => ({ "2026-01": entries });

  it("names only the supplier whose amount changed", () => {
    const after = jan(entry("מקאטי", 1000.01, "sup-1"), entry("גרינטי", 500, "sup-2"));
    expect(changedSupplierIds(q1, after, JAN)).toEqual(["sup-1"]);
  });

  it("names both suppliers when a name moves from one to the other", () => {
    const after = jan(entry("מקאטי", 1000, "sup-9"), entry("גרינטי", 500, "sup-2"));
    expect(changedSupplierIds(q1, after, JAN)?.sort()).toEqual(["sup-1", "sup-9"]);
  });

  it("names the supplier a name was unlinked from", () => {
    const after = jan(entry("מקאטי", 1000, null), entry("גרינטי", 500, "sup-2"));
    expect(changedSupplierIds(q1, after, JAN)).toEqual(["sup-1"]);
  });

  it("names a supplier that appeared or disappeared, even at 0", () => {
    expect(changedSupplierIds(jan(), jan(entry("מקאטי", 0, "sup-1")), JAN)).toEqual(["sup-1"]);
    expect(changedSupplierIds(jan(entry("מקאטי", 0, "sup-1")), jan(), JAN)).toEqual(["sup-1"]);
  });

  it("ignores float noise below an agora but never a real agora", () => {
    const before = jan(entry("מקאטי", 0.3, "sup-1"), entry("זר", 0.3, null));
    const noise = jan(entry("מקאטי", 0.1 + 0.2, "sup-1"), entry("זר", 0.1 + 0.2, null));
    expect(changedMonths(before, noise)).toEqual(JAN);
    expect(changedSupplierIds(before, noise, JAN)).toEqual([]);
    expect(changedSupplierIds(jan(entry("א", 4255888.99, "s")), jan(entry("א", 4255889, "s")), JAN)).toEqual(["s"]);
  });

  it("looks only at the months it was given", () => {
    expect(changedSupplierIds(q1, { ...q1, "2026-02": [entry("מקאטי", 1, "sup-1")] }, JAN)).toEqual([]);
  });

  // null = "can't tell": the caller flags every supplier, as before this function existed.
  describe("falls back to all suppliers", () => {
    it("when there is no old data, or the month is new", () => {
      expect(changedSupplierIds(undefined, q1, JAN)).toBeNull();
      expect(changedSupplierIds(q1, { "2026-04": [entry("מקאטי", 1, "sup-1")] }, ["2026-04"])).toBeNull();
    });

    it("when a month was removed", () => {
      expect(changedSupplierIds(q1, {}, JAN)).toBeNull();
    });

    it("when an unlinked name resolves to a supplier (alias added)", () => {
      const before = jan(entry("מקאטי", 1000, null));
      expect(changedSupplierIds(before, jan(entry("מקאטי", 1000, "sup-1")), JAN)).toBeNull();
    });

    it("when an unlinked name changed, appeared or vanished", () => {
      const before = jan(entry("זר", 10, null));
      expect(changedSupplierIds(before, jan(entry("זר", 11, null)), JAN)).toBeNull();
      expect(changedSupplierIds(before, jan(), JAN)).toBeNull();
      expect(changedSupplierIds(jan(), before, JAN)).toBeNull();
    });

    it("when an amount is not a number", () => {
      const broken = jan(entry("זר", NaN, null));
      expect(changedSupplierIds(broken, broken, JAN)).toBeNull();
    });
  });

  it("never leaves out a supplier whose period amount moved (random edits)", () => {
    let seed = 7;
    const rand = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    const ids = [null, "a", "b", "c", "d"];
    const months = ["2026-01", "2026-02", "2026-03"];
    let scoped = 0;
    for (let i = 0; i < 3000; i++) {
      const before: MonthlyBreakdown = Object.fromEntries(
        months.map((m) => [m, ["א", "ב", "ג", "ד"].map((n) => entry(n, rand(500) / 100, ids[rand(5)]))])
      );
      const after = structuredClone(before);
      for (let k = rand(3); k >= 0; k--) {
        const edited = after[months[rand(3)]][rand(4)];
        if (rand(2)) edited.amount = rand(500) / 100;
        else edited.supplierId = ids[rand(5)];
      }
      const changed = changedSupplierIds(before, after, changedMonths(before, after));
      if (!changed) continue;
      scoped++;
      for (const id of ["a", "b", "c", "d"].filter((s) => !changed.includes(s))) {
        for (const [from, to] of [["2026-01-01", "2026-03-31"], ["2026-02-01", "2026-02-28"]]) {
          const was = getAmountForPeriod(before, id, from, to);
          const is = getAmountForPeriod(after, id, from, to);
          expect(was === null).toBe(is === null);
          expect(Math.abs((was ?? 0) - (is ?? 0))).toBeLessThan(0.005);
        }
      }
    }
    expect(scoped).toBeGreaterThan(500);
  });
});
