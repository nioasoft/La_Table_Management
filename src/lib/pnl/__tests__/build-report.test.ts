import { describe, expect, it } from "vitest";

import { buildReport, type ReportInput } from "@/lib/pnl/build-report";
import { addMonths, DEFAULT_VIEW, EXPORT_VIEW, lastFullMonth, monthLabel, reportColumns } from "@/lib/pnl/months";

describe("months", () => {
  it("steps across the year boundary", () => {
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2025-11", 3)).toBe("2026-02");
    expect(addMonths("2026-11", -12)).toBe("2025-11");
  });

  it("opens the report on the last month that already ended", () => {
    expect(lastFullMonth("2026-12-16")).toBe("2026-11");
    expect(lastFullMonth("2027-01-01")).toBe("2026-12");
  });

  it("names months in Hebrew", () => {
    expect(monthLabel("2026-11")).toBe("נובמבר 2026");
  });

  it("shows four months, the same month last year and the year so far", () => {
    expect(reportColumns("2026-02", DEFAULT_VIEW)).toEqual([
      { key: "2025-11", kind: "month", months: ["2025-11"] },
      { key: "2025-12", kind: "month", months: ["2025-12"] },
      { key: "2026-01", kind: "month", months: ["2026-01"] },
      { key: "2026-02", kind: "month", months: ["2026-02"] },
      { key: "prev-year", kind: "prevYear", months: ["2025-02"] },
      { key: "ytd", kind: "ytd", months: ["2026-01", "2026-02"] },
    ]);
  });

  it("shows January up to the report month in the full-year view", () => {
    expect(reportColumns("2026-03", EXPORT_VIEW).map((c) => c.key)).toEqual(["2026-01", "2026-02", "2026-03", "ytd"]);
  });

  it("shows only the report month when nothing else is asked for", () => {
    expect(reportColumns("2026-11", { span: "1", lastYear: false, ytd: false }).map((c) => c.key)).toEqual(["2026-11"]);
  });

  it("adds last year and the year so far each on its own", () => {
    expect(reportColumns("2026-11", { span: "2", lastYear: true, ytd: false }).map((c) => c.key)).toEqual(["2026-10", "2026-11", "prev-year"]);
    expect(reportColumns("2026-11", { span: "1", lastYear: false, ytd: true }).map((c) => c.key)).toEqual(["2026-11", "ytd"]);
  });
});

const sections: ReportInput["sections"] = [
  { id: "revenue", name: "הכנסות", kind: "revenue", position: 1, defaultOpen: true },
  { id: "food", name: "עלות מזון", kind: "cost", position: 2, defaultOpen: false },
  { id: "rent", name: "שכירות ודמי ניהול", kind: "expense", position: 3, defaultOpen: true },
  { id: "finance", name: "מימון ואחר", kind: "finance", position: 9, defaultOpen: false },
];

const input = (over: Partial<ReportInput> = {}): ReportInput => ({
  month: "2026-11",
  view: DEFAULT_VIEW,
  flagUntil: "2026-11",
  settings: [],
  sections,
  sortCodeSections: new Map([[700, "revenue"], [710, "food"], [711, "food"], [730, "rent"], [900, "finance"]]),
  accounts: [
    { accountKey: "הכנסות", name: "הכנסות", displayName: null, sortCode: 700, sectionId: null },
    { accountKey: "הכנסותנ", name: "הכנסות נתנזון", displayName: null, sortCode: 700, sectionId: null },
    { accountKey: "ק בשר", name: "קניות בשר", displayName: null, sortCode: 710, sectionId: null },
    { accountKey: "מלאי ס", name: "מלאי סגירה", displayName: null, sortCode: 711, sectionId: null },
    { accountKey: "ניהול", name: "דמי ניהול קניון", displayName: "דמי ניהול", sortCode: 730, sectionId: null },
  ],
  amounts: [
    { accountKey: "הכנסות", month: "2026-11", amount: 800 },
    { accountKey: "הכנסותנ", month: "2026-11", amount: 200 },
    { accountKey: "ק בשר", month: "2026-11", amount: -400 },
    { accountKey: "מלאי ס", month: "2026-11", amount: 100 },
    { accountKey: "ניהול", month: "2026-11", amount: -50 },
    { accountKey: "הכנסות", month: "2026-10", amount: 500 },
    { accountKey: "הכנסות", month: "2026-01", amount: 1000 },
    { accountKey: "הכנסות", month: "2025-11", amount: 600 },
    { accountKey: "ק בשר", month: "2025-11", amount: -300 },
  ],
  ...over,
});

const at = (report: ReturnType<typeof buildReport>, key: string) => report.columns.findIndex((c) => c.key === key);

describe("buildReport", () => {
  it("shows income and costs as positive numbers, each with its share of revenue", () => {
    const report = buildReport(input());
    const nov = at(report, "2026-11");
    const [revenue, food, rent] = report.sections;
    expect(revenue.cells[nov]).toEqual({ amount: 1000, share: 1 });
    expect(food.cells[nov]).toEqual({ amount: 300, share: 0.3 });
    expect(rent.cells[nov]).toEqual({ amount: 50, share: 0.05 });
  });

  it("subtracts closing stock inside the food section", () => {
    const report = buildReport(input());
    const food = report.sections.find((s) => s.id === "food");
    expect(food?.accounts.map((a) => [a.name, a.cells[at(report, "2026-11")].amount])).toEqual([
      ["קניות בשר", 400],
      ["מלאי סגירה", -100],
    ]);
  });

  it("leaves an excluded account out of the sections, the totals and the percentages", () => {
    const base = input();
    const extra = { accountKey: "שכד משרד", name: "שכד משרד", displayName: null, sortCode: null, sectionId: "excluded" };
    const excluded = { id: "excluded", name: "לא בדוח", kind: "excluded" as const, position: 1000, defaultOpen: false };
    const report = buildReport({
      ...base,
      sections: [...base.sections, excluded],
      accounts: [...base.accounts, extra],
      amounts: [...base.amounts, { accountKey: "שכד משרד", month: "2026-11", amount: 3000 }],
    });
    expect(report).toEqual(buildReport(base));
  });

  describe("a section's target", () => {
    const withTarget = (target: number | null, over: Partial<ReportInput> = {}) => {
      const report = buildReport(input({ sections: sections.map((s) => (s.id === "food" ? { ...s, target } : s)), ...over }));
      const food = report.sections.find((s) => s.id === "food");
      return { report, food, above: food?.overTarget[at(report, "2026-11")] };
    };
    const share = withTarget(null).food?.cells[at(withTarget(null).report, "2026-11")].share ?? 0;

    it("marks a month above it, and not one exactly on it as shown", () => {
      expect(share).toBeGreaterThan(0);
      expect(withTarget(share - 0.01).above).toBe(true);
      expect(withTarget(share).above).toBe(false);
    });

    it("marks nothing without a target, in last year's column, or in a month that has not ended", () => {
      expect(withTarget(null).food?.overTarget.some(Boolean)).toBe(false);
      const { report, food } = withTarget(0.001);
      expect(food?.overTarget[report.columns.findIndex((c) => c.kind === "prevYear")]).toBe(false);
      expect(withTarget(0.001, { flagUntil: "2026-10" }).above).toBe(false);
    });
  });

  it("adds up the suppliers' purchases before stock and transfers, whatever the sort order", () => {
    const base = input();
    const report = buildReport({
      ...base,
      // Moved into food by hand: a purchase, though its code sorts after the stock's.
      accounts: [...base.accounts, { accountKey: "יין", name: "קניות יין", displayName: null, sortCode: 740, sectionId: "food" }],
      amounts: [...base.amounts, { accountKey: "יין", month: "2026-11", amount: -30 }],
    });
    const food = report.sections.find((s) => s.id === "food");
    expect(food?.accounts.map((a) => a.name)).toEqual(["קניות בשר", "קניות יין", "מלאי סגירה"]);
    expect(food?.subtotal?.count).toBe(2);
    expect(food?.subtotal?.cells[at(report, "2026-11")]).toEqual({ amount: 430, share: 0.43 });
    expect(food?.cells[at(report, "2026-11")].amount).toBe(330);
  });

  it("has no purchases line in other sections, or when nothing follows it", () => {
    const report = buildReport(input({ amounts: [{ accountKey: "ק בשר", month: "2026-11", amount: -400 }, { accountKey: "ניהול", month: "2026-11", amount: -50 }] }));
    expect(report.sections.map((s) => s.subtotal)).toEqual([null, null]);
  });

  it("totals revenue, expenses and profit per column", () => {
    const report = buildReport(input());
    const nov = at(report, "2026-11");
    expect(report.totals.revenue[nov].amount).toBe(1000);
    expect(report.totals.expenses[nov]).toEqual({ amount: 350, share: 0.35 });
    expect(report.totals.profit[nov]).toEqual({ amount: 650, share: 0.65 });
  });

  it("compares to the same month last year and adds up the year so far", () => {
    const report = buildReport(input());
    expect(report.totals.profit[at(report, "prev-year")].amount).toBe(300);
    expect(report.totals.revenue[at(report, "ytd")].amount).toBe(2500);
  });

  it("has no share for an account with nothing in the column", () => {
    const revenue = buildReport(input()).sections[0];
    const report = buildReport(input());
    const second = revenue.accounts.find((x) => x.accountKey === "הכנסותנ");
    expect(second?.cells[at(report, "2026-10")]).toMatchObject({ amount: 0, share: null });
  });

  it("has no share when the column has no revenue", () => {
    const report = buildReport(input({ amounts: [{ accountKey: "ניהול", month: "2026-11", amount: -50 }] }));
    const rent = report.sections.find((s) => s.id === "rent");
    expect(rent?.cells[at(report, "2026-11")]).toEqual({ amount: 50, share: null });
  });

  it("marks a column nobody posted to, like last year for a new branch", () => {
    const report = buildReport(input({ amounts: [{ accountKey: "הכנסות", month: "2026-11", amount: 800 }] }));
    expect(report.columns[at(report, "prev-year")].hasData).toBe(false);
    expect(report.columns[at(report, "2026-11")].hasData).toBe(true);
  });

  it("uses Reut's name for the row and keeps Hashavshevet's beside it", () => {
    const rent = buildReport(input()).sections.find((s) => s.id === "rent");
    expect(rent?.accounts[0]).toMatchObject({ name: "דמי ניהול", originalName: "דמי ניהול קניון" });
  });

  it("leaves out accounts with nothing in any shown column", () => {
    const report = buildReport(input({ amounts: [{ accountKey: "הכנסות", month: "2026-11", amount: 800 }] }));
    expect(report.sections.flatMap((s) => s.accounts.map((a) => a.accountKey))).toEqual(["הכנסות"]);
  });

  it("puts an account with an unmapped or unknown sort code under 'not assigned', and still counts it in the profit", () => {
    const base = input();
    const report = buildReport({
      ...base,
      accounts: [
        ...base.accounts,
        { accountKey: "חדש", name: "חשבון חדש", displayName: null, sortCode: 745, sectionId: null },
        { accountKey: "פחת", name: "פחת", displayName: null, sortCode: null, sectionId: null },
      ],
      amounts: [
        ...base.amounts,
        { accountKey: "חדש", month: "2026-11", amount: -30 },
        { accountKey: "פחת", month: "2026-11", amount: -20 },
      ],
    });
    const last = report.sections.at(-1);
    expect(last).toMatchObject({ id: "unassigned", kind: "unassigned", defaultOpen: false });
    expect(last?.accounts.map((a) => a.accountKey).sort()).toEqual(["חדש", "פחת"]);
    expect(report.totals.profit[at(report, "2026-11")].amount).toBe(600);
  });

  it("lets an account's own section win over its sort code", () => {
    const base = input();
    const report = buildReport({
      ...base,
      accounts: base.accounts.map((a) => (a.accountKey === "ניהול" ? { ...a, sectionId: "finance" } : a)),
    });
    expect(report.sections.map((s) => s.id)).toEqual(["revenue", "food", "finance"]);
  });

  it("counts an amount whose account is unknown instead of dropping it", () => {
    const base = input();
    const report = buildReport({ ...base, amounts: [...base.amounts, { accountKey: "רוח", month: "2026-11", amount: -10 }] });
    expect(report.totals.profit[at(report, "2026-11")].amount).toBe(640);
    expect(report.sections.at(-1)?.id).toBe("unassigned");
  });

  it("adds cents exactly", () => {
    const report = buildReport(
      input({
        amounts: [
          { accountKey: "הכנסות", month: "2026-11", amount: 0.1 },
          { accountKey: "הכנסותנ", month: "2026-11", amount: 0.2 },
        ],
      })
    );
    expect(report.totals.revenue[at(report, "2026-11")].amount).toBe(0.3);
  });

  it("keeps every amount of the column: profit equals the sum of all movements", () => {
    const base = input();
    const sum = base.amounts.filter((a) => a.month === "2026-11").reduce((s, a) => s + a.amount, 0);
    const report = buildReport(base);
    expect(report.totals.profit[at(report, "2026-11")].amount).toBe(sum);
  });
});

describe("what Reut should look at", () => {
  const back = (n: number) => addMonths("2026-11", -n);
  const every = (accountKey: string, amount: number, months: number[]) => months.map((n) => ({ accountKey, month: back(n), amount }));
  const revenue = every("הכנסות", 1000, [0, 1, 2, 3, 4]);
  const rentCell = (over: Partial<ReportInput>) => {
    const report = buildReport(input({ ...over, amounts: [...revenue, ...(over.amounts ?? [])] }));
    const row = report.sections.find((s) => s.id === "rent")?.accounts[0];
    return { report, cell: row?.cells[at(report, "2026-11")] };
  };
  const setting = (over: Partial<ReportInput["settings"][number]>) => [
    { accountKey: "ניהול", month: "2026-11", manualAmount: null, checked: false, problem: false, note: null, ledgerAmount: 0, ...over },
  ];

  it("marks an expense that came every month and did not come now, even when only this month is shown", () => {
    const view = { span: "1", lastYear: false, ytd: false } as const;
    const { cell } = rentCell({ view, amounts: every("ניהול", -5000, [1, 2, 3]) });
    expect(cell).toMatchObject({ mark: "missing", amount: 0, ledger: 0 });
  });

  it("keeps marking it in the months after", () => {
    expect(rentCell({ amounts: every("ניהול", -5000, [3, 4, 5, 6, 7, 8, 9, 10]) }).cell?.mark).toBe("missing");
  });

  it("stops marking an account that ended months ago, also when a small correction came since", () => {
    const ended = every("ניהול", -5000, [4, 5, 6, 7, 8, 9, 10, 11]);
    expect(rentCell({ amounts: ended }).cell?.mark ?? null).toBeNull();
    expect(rentCell({ amounts: [...ended, ...every("ניהול", 10, [3])] }).cell?.mark ?? null).toBeNull();
  });

  it("leaves an account that comes every second month alone in the month between", () => {
    expect(rentCell({ amounts: every("ניהול", -5000, [1, 3, 5, 7, 9, 11]) }).cell?.mark).toBeNull();
  });

  it("marks an account that comes every second month when its month passed, also after one late bill", () => {
    expect(rentCell({ amounts: every("ניהול", -5000, [2, 4, 6, 8, 10, 12]) }).cell?.mark).toBe("missing");
    expect(rentCell({ amounts: every("ניהול", -5000, [2, 5, 7, 9, 11, 12]) }).cell?.mark).toBe("missing");
  });

  it("expects nothing from bills with no rhythm, too few of them, or two rounds without one", () => {
    const marks = [[2, 3, 7, 8, 12], [2, 4, 6], [4, 6, 8, 10, 12]].map((m) => rentCell({ amounts: every("ניהול", -5000, m) }).cell?.mark ?? null);
    expect(marks).toEqual([null, null, null]);
  });

  it("marks nothing in a month that has not ended, or that nobody posted to", () => {
    expect(rentCell({ flagUntil: "2026-10", amounts: every("ניהול", -5000, [1, 2, 3]) }).cell?.mark).toBeNull();
    const report = buildReport(input({ amounts: every("ניהול", -5000, [1, 2, 3]) }));
    expect(report.sections[0].accounts[0].cells[at(report, "2026-11")].mark).toBeNull();
  });

  it("marks an amount far from the last three months, not a small one", () => {
    const usual = every("ניהול", -5000, [1, 2, 3]);
    expect(rentCell({ amounts: [...usual, ...every("ניהול", -12000, [0])] }).cell?.mark).toBe("jump");
    expect(rentCell({ amounts: [...usual, ...every("ניהול", -6500, [0])] }).cell?.mark).toBeNull();
    expect(rentCell({ amounts: [...every("ניהול", -100, [1, 2, 3]), ...every("ניהול", -900, [0])] }).cell?.mark).toBeNull();
  });

  it("shows a manual amount in the row, the section, the profit and the year so far", () => {
    const { report, cell } = rentCell({ amounts: every("ניהול", -50, [1, 2, 3]), settings: setting({ manualAmount: -60, note: "מחכה לחשבונית" }) });
    expect(cell).toMatchObject({ mark: "manual", amount: 60, ledger: 0, note: "מחכה לחשבונית", replaced: null });
    expect(report.totals.profit[at(report, "2026-11")].amount).toBe(940);
    expect(report.totals.expenses[at(report, "ytd")].amount).toBe(210);
  });

  it("goes back to the ledger once Hashavshevet's amount changed, and tells what was replaced", () => {
    const { cell } = rentCell({ amounts: every("ניהול", -55, [0]), settings: setting({ manualAmount: -60 }) });
    expect(cell).toMatchObject({ mark: null, amount: 55, replaced: 60 });
  });

  it("a flag marked not OK stays that way until the amount changes", () => {
    const amounts = every("ניהול", -5000, [1, 2, 3]);
    const settings = setting({ problem: true });
    expect(rentCell({ amounts, settings }).cell?.mark).toBe("problem");
    expect(rentCell({ amounts: [...amounts, ...every("ניהול", -5000, [0])], settings }).cell?.mark).toBeNull();
  });

  it("a checked flag turns grey, and opens again when the amount changes", () => {
    const amounts = every("ניהול", -5000, [1, 2, 3]);
    expect(rentCell({ amounts, settings: setting({ checked: true }) }).cell?.mark).toBe("checked");
    expect(
      rentCell({ amounts: [...amounts, ...every("ניהול", -20000, [0])], settings: setting({ checked: true }) }).cell?.mark
    ).toBe("jump");
  });
});
