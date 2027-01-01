import { describe, expect, it } from "vitest";

import { buildReport, type CellSetting, type ReportInput } from "@/lib/pnl/build-report";
import { addMonths } from "@/lib/pnl/months";
import { viewerReport } from "@/lib/pnl/publication";
import { rentFlag, rentOf, ruleFor, type RentPart, type RentRule } from "@/lib/pnl/rent";
import { partOf, typedPart } from "@/lib/pnl/rent-form";
import { termsText } from "@/lib/pnl/rent-text";

const month = "2026-11";
const percent = (share: number, base: string[] | null = null): RentPart => ({ kind: "percent", share, base });
const rule = (over: Partial<RentRule> = {}): RentRule => ({ accountKey: "שכד", fromMonth: "2026-01", parts: [percent(0.03, ["א"])], fillMissing: false, ...over });
const cell = (over: Partial<CellSetting>): CellSetting => ({
  accountKey: "שכד", month, manualAmount: null, checked: false, problem: false, note: null, ledgerAmount: 0, ...over,
});
/** Two restaurants' income, 600,000 and 400,000, and the rent booked. */
const input = (rent: number, over: Partial<ReportInput> = {}): ReportInput => ({
  month,
  view: { span: "2", lastYear: false, ytd: false },
  flagUntil: month,
  settings: [],
  sections: [
    { id: "revenue", name: "הכנסות", kind: "revenue", position: 1, defaultOpen: true },
    { id: "rent", name: "שכירות", kind: "expense", position: 2, defaultOpen: true },
  ],
  sortCodeSections: new Map([[700, "revenue"], [730, "rent"]]),
  accounts: [
    { accountKey: "א", name: "הכנסות א", displayName: "מסעדה א", sortCode: 700, sectionId: null },
    { accountKey: "ב", name: "הכנסות ב", displayName: null, sortCode: 700, sectionId: null },
    { accountKey: "שכד", name: "שכר דירה", displayName: null, sortCode: 730, sectionId: null },
  ],
  amounts: [
    { accountKey: "א", month, amount: 600000 },
    { accountKey: "ב", month, amount: 400000 },
    ...(rent ? [{ accountKey: "שכד", month, amount: -rent }] : []),
  ],
  rentRules: [rule()],
  ...over,
});
const rentRow = (source: ReportInput, at = 1) => {
  const report = buildReport(source);
  const row = report.sections.find((s) => s.id === "rent")?.accounts[0];
  return { report, row, cell: row?.cells[at] };
};

describe("which terms apply", () => {
  it("takes the latest rule that already started, for this account only", () => {
    const rules = [rule({ fromMonth: "2026-06" }), rule(), rule({ accountKey: "אחר", fromMonth: "2026-08" })];
    expect(ruleFor(rules, "שכד", "2026-11")?.fromMonth).toBe("2026-06");
    expect(ruleFor(rules, "שכד", "2026-05")?.fromMonth).toBe("2026-01");
    expect(ruleFor(rules, "שכד", "2025-12")).toBeNull();
  });
});

describe("the amount by the lease", () => {
  const incomeOf = () => 50_000_000;
  const total = (parts: RentPart[], income = incomeOf) => rentOf(parts, income)?.reduce((sum, p) => sum + p.amount, 0);

  it("adds up fixed amounts and percents", () => {
    expect(total([percent(0.03)])).toBe(1_500_000);
    expect(total([{ kind: "fixed", amount: 12000.5 }, percent(0.01)])).toBe(1_200_050 + 500_000);
  });

  it("takes the minimum until the percent passes it", () => {
    expect(total([{ kind: "greater", amount: 20000, share: 0.03, base: null }])).toBe(2_000_000);
    expect(total([{ kind: "greater", amount: 10000, share: 0.03, base: null }])).toBe(1_500_000);
  });

  it("says nothing about a percent of income that was not posted yet, and a fixed rent needs no income", () => {
    expect(rentOf([percent(0.03)], () => 0)).toBeNull();
    expect(rentOf([{ kind: "greater", amount: 10000, share: 0.03, base: null }], () => 0)).toBeNull();
    expect(total([{ kind: "fixed", amount: 100 }], () => 0)).toBe(10_000);
  });

  it("lets a small distance go", () => {
    expect(rentFlag(1_836_000, 1_800_000)).toBeNull();
    expect(rentFlag(1_836_100, 1_800_000)).toBe("offRent");
    expect(rentFlag(1_763_900, 1_800_000)).toBe("offRent");
    expect(rentFlag(40_000, 50_000)).toBeNull();
    expect(rentFlag(0, 50_000)).toBe("missing");
  });
});

describe("rent in the report", () => {
  it("compares with a percent of the chosen income only", () => {
    const { row, cell: c } = rentRow(input(18000));
    expect(c).toMatchObject({ amount: 18000, mark: null, rent: { expected: 18000, parts: [{ income: 600000, amount: 18000 }] } });
    expect(termsText(row?.rentTerms ?? [])).toBe("3% ממסעדה א");
  });

  it.each([21000, 12000])("marks %i, which is not 3%%", (booked) => {
    expect(rentRow(input(booked)).cell?.mark).toBe("offRent");
  });

  it("adds up two restaurants on one invoice", () => {
    const rentRules = [rule({ parts: [percent(0.03, ["א"]), percent(0.05, ["ב"])] })];
    expect(rentRow(input(38000, { rentRules })).cell).toMatchObject({ mark: null, rent: { expected: 38000 } });
  });

  it("is missing with no history at all, and the report's numbers do not change", () => {
    const { report, cell: c } = rentRow(input(0));
    expect(c).toMatchObject({ amount: 0, mark: "missing", rent: { expected: 18000 } });
    expect(report.totals.profit[1].amount).toBe(1000000);
  });

  it("replaces the jump rule: a percent rent moves with the income", () => {
    const usual = [1, 2, 3].map((n) => ({ accountKey: "שכד", month: addMonths(month, -n), amount: -5000 }));
    const source = input(18000);
    const amounts = [...source.amounts, ...usual];
    expect(rentRow({ ...source, amounts }).cell?.mark).toBeNull();
    expect(rentRow({ ...source, amounts, rentRules: [] }).cell?.mark).toBe("jump");
  });

  it("counts her manual income, and her word on the rent comes first", () => {
    const income = cell({ accountKey: "א", manualAmount: 700000, ledgerAmount: 600000 });
    expect(rentRow(input(21000, { settings: [income] })).cell).toMatchObject({ mark: null, rent: { expected: 21000 } });
    expect(rentRow(input(21000, { settings: [cell({ checked: true, ledgerAmount: -21000 })] })).cell?.mark).toBe("checked");
    expect(rentRow(input(21000, { settings: [cell({ manualAmount: -18000, ledgerAmount: -21000 })] })).cell).toMatchObject({ mark: "manual", amount: 18000 });
  });

  it("does not flag a month that is still being posted, or one before the lease", () => {
    expect(rentRow(input(21000, { flagUntil: "2026-10" })).cell?.mark).toBeNull();
    expect(rentRow(input(21000, { rentRules: [rule({ fromMonth: "2026-12" })] }))).toMatchObject({ row: { rentTerms: null }, cell: { mark: null, rent: null } });
  });

  it("does not compare an account that left the report", () => {
    const source = input(21000);
    const sections = [...source.sections, { id: "excluded", name: "לא בדוח", kind: "excluded" as const, position: 99, defaultOpen: false }];
    const accounts = source.accounts.map((a) => (a.accountKey === "שכד" ? { ...a, sectionId: "excluded" } : a));
    expect(buildReport({ ...source, sections, accounts }).sections.map((s) => s.id)).toEqual(["revenue"]);
  });

  it("sums the year so far only when every month of it has terms", () => {
    const view = { span: "1", lastYear: false, ytd: true } as const;
    const amounts = Array.from({ length: 11 }, (_, i) => addMonths("2026-01", i)).flatMap((m) => [
      { accountKey: "א", month: m, amount: 100000 },
      { accountKey: "שכד", month: m, amount: -3000 },
    ]);
    expect(rentRow(input(0, { view, amounts })).cell?.rent).toEqual({ expected: 33000, parts: [] });
    expect(rentRow(input(0, { view, amounts, rentRules: [rule({ fromMonth: "2026-02" })] })).cell?.rent).toBeNull();
  });
});

describe("the calculated rent in place of a missing invoice", () => {
  const rentRules = [rule({ fillMissing: true })];

  it("counts in the cost and the profit until something is booked", () => {
    const { report, cell: c } = rentRow(input(0, { rentRules }));
    expect(c).toMatchObject({ amount: 18000, ledger: 0, mark: "calculated" });
    expect(report.totals.profit[1].amount).toBe(982000);
    expect(rentRow(input(18500, { rentRules })).cell).toMatchObject({ amount: 18500, mark: "offRent" });
  });

  it("stays out of a running month, of a month nobody posted to, and of one she already answered", () => {
    expect(rentRow(input(0, { rentRules, flagUntil: "2026-10" })).cell).toBeUndefined();
    const fixed = [rule({ fillMissing: true, parts: [{ kind: "fixed", amount: 9000 }] })];
    expect(rentRow(input(0, { rentRules: fixed }), 0).cell).toMatchObject({ amount: 0, mark: null });
    expect(rentRow(input(0, { rentRules, settings: [cell({ checked: true })] })).cell).toMatchObject({ amount: 0, mark: "checked" });
  });

  it("reaches viewers marked, without the lease's terms", () => {
    const seen = viewerReport(rentRow(input(0, { rentRules })).report);
    const row = seen.sections.find((s) => s.id === "rent")?.accounts[0];
    expect(row).toMatchObject({ rentTerms: null, cells: [{}, { amount: 18000, mark: "calculated", rent: null }] });
  });
});

describe("typing the terms", () => {
  it("reads a percent and an amount, and gives them back as typed", () => {
    expect(partOf({ kind: "greater", amount: "12,500 ₪", percent: "3.25%", base: [] })).toEqual({ kind: "greater", amount: 12500, share: 0.0325, base: null });
    const part: RentPart = { kind: "percent", share: 0.035, base: ["א"] };
    expect(typedPart(part)).toMatchObject({ percent: "3.5" });
    expect(partOf(typedPart(part))).toEqual(part);
  });

  it.each([{ percent: "" }, { percent: "0" }, { percent: "101" }, { percent: "שלוש" }, { kind: "fixed" as const, amount: "" }])("rejects %o", (over) => {
    expect(partOf({ kind: "percent", amount: "", percent: "", base: [], ...over })).toBeNull();
  });
});
