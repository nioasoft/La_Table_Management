import { describe, expect, it } from "vitest";

import { buildReport, type CellSetting, type ReportInput } from "@/lib/pnl/build-report";
import { addMonths, DEFAULT_VIEW, MONTH_SPANS } from "@/lib/pnl/months";
import { changedSince, narrowReport, PUBLISHED_VIEW, rowAccounts, viewerReport } from "@/lib/pnl/publication";

const month = "2026-11";
const cell = (accountKey: string, over: Partial<CellSetting>): CellSetting => ({
  accountKey, month, manualAmount: null, checked: false, problem: false, note: null, ledgerAmount: 0, ...over,
});
const usual = (accountKey: string) => [1, 2, 3].map((n) => ({ accountKey, month: addMonths(month, -n), amount: -5000 }));
const input = (settings: CellSetting[]): ReportInput => ({
  month,
  view: PUBLISHED_VIEW,
  flagUntil: month,
  settings,
  sections: [
    { id: "revenue", name: "הכנסות", kind: "revenue", position: 1, defaultOpen: true },
    { id: "rent", name: "שכירות", kind: "expense", position: 2, defaultOpen: false, target: 0.01 },
  ],
  sortCodeSections: new Map([[700, "revenue"], [730, "rent"]]),
  accounts: ["א", "ב", "ג", "ד"].map((k) => ({ accountKey: k, name: `חשבון ${k}`, displayName: k === "א" ? "שם של רעות" : null, sortCode: 730, sectionId: null }))
    .concat([{ accountKey: "ה", name: "הכנסות", displayName: null, sortCode: 700, sectionId: null }]),
  amounts: [{ accountKey: "ה", month, amount: 100000 }, ...["א", "ב", "ג", "ד"].flatMap(usual)],
});
const settings = [
  cell("א", { checked: true, note: "סוד" }),
  cell("ב", { problem: true, note: "סוד" }),
  cell("ג", { manualAmount: -4000, note: "חסרה חשבונית" }),
];
const live = buildReport(input(settings));
const seen = viewerReport(live);
const at = seen.columns.findIndex((c) => c.key === month);

describe("what a viewer gets", () => {
  it("carries no note but a manual amount's, no check and no original name anywhere", () => {
    const text = JSON.stringify(seen);
    for (const hidden of ["סוד", "checked", "חשבון א"]) expect(text).not.toContain(hidden);
    expect(JSON.stringify(live)).toContain("סוד");
    expect(seen.sections[1].accounts.find((a) => a.accountKey === "ג")?.cells[at].note).toBe("חסרה חשבונית");
  });

  it("keeps the marks missing, not OK and manual, and every amount", () => {
    const marks = seen.sections[1].accounts.map((a) => [a.accountKey, a.cells[at].mark]);
    expect(Object.fromEntries(marks)).toEqual({ א: null, ב: "problem", ג: "manual", ד: "missing" });
    expect(seen.totals).toEqual(live.totals);
  });

  it("shows the targets, and which section is above its own", () => {
    expect(seen.sections[1].target).toBe(0.01);
    expect(seen.sections[1].overTarget[at]).toBe(true);
  });

  it("opens only rows the report has", () => {
    expect(rowAccounts(seen, { accountKey: "ב" })).toEqual(["ב"]);
    expect(rowAccounts(seen, { sectionId: "revenue" })).toEqual(["ה"]);
    expect(rowAccounts(seen, { accountKey: "אחר" })).toBeNull();
    expect(rowAccounts(seen, { sectionId: "food" })).toBeNull();
  });
});

describe("the columns a viewer chooses", () => {
  /** A purchase nobody made for half a year, so a short view has no row for it. */
  const old = { accountKey: "ו", name: "ספק ישן", displayName: null, sortCode: 710, sectionId: null };
  const base = input(settings);
  const wide: ReportInput = {
    ...base,
    sections: [...base.sections, { id: "food", name: "מזון", kind: "cost", position: 3, defaultOpen: false }],
    sortCodeSections: new Map([...base.sortCodeSections, [710, "food"], [711, "food"]]),
    accounts: [...base.accounts, old, { ...old, accountKey: "ז", name: "ספק" }, { ...old, accountKey: "ח", name: "מלאי", sortCode: 711 }],
    amounts: [
      ...base.amounts,
      { accountKey: "ו", month: addMonths(month, -8), amount: -700 },
      { accountKey: "ז", month, amount: -300 },
      { accountKey: "ח", month, amount: -50 },
    ],
  };
  const stored = viewerReport(buildReport(wide));

  it("are the report built for just those columns", () => {
    for (const span of MONTH_SPANS) {
      for (const view of [{ span, lastYear: true, ytd: true }, { span, lastYear: false, ytd: false }]) {
        // Narrowed too: a row that is there only for Reut's "checked" has nothing to show a viewer.
        expect(narrowReport(stored, view)).toEqual(narrowReport(viewerReport(buildReport({ ...wide, view })), view));
      }
    }
  });

  it("are the ones there are, in a month approved with fewer", () => {
    const before = viewerReport(buildReport({ ...wide, view: DEFAULT_VIEW }));
    expect(narrowReport(before, PUBLISHED_VIEW).columns).toEqual(before.columns);
  });
});

describe("changed since the approval", () => {
  /** The database stores an object's keys in its own order. */
  const reordered = JSON.parse(JSON.stringify(seen), (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v
  );

  it("is false for the same report, and for what the viewer does not see", () => {
    expect(changedSince(reordered, live)).toBe(false);
    expect(changedSince(reordered, buildReport(input(settings.map((s) => (s.manualAmount === null ? { ...s, note: "אחר" } : s)))))).toBe(false);
  });

  it("is true when an amount, its note or a mark changed", () => {
    expect(changedSince(reordered, buildReport(input([...settings.slice(0, 2), cell("ג", { manualAmount: -4000, note: "אחר" })])))).toBe(true);
    expect(changedSince(reordered, buildReport(input([...settings.slice(0, 2), cell("ג", { manualAmount: -4100 })])))).toBe(true);
    expect(changedSince(reordered, buildReport(input([settings[0], settings[2]])))).toBe(true);
  });
});
