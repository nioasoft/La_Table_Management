import { describe, expect, it } from "vitest";

import { buildReport, type CellSetting, type ReportInput } from "@/lib/pnl/build-report";
import { addMonths } from "@/lib/pnl/months";
import { changedSince, PUBLISHED_VIEW, rowAccounts, viewerReport } from "@/lib/pnl/publication";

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
  it("carries no note but a manual amount's, no check, no target and no original name anywhere", () => {
    const text = JSON.stringify(seen);
    for (const hidden of ["סוד", "checked", "0.01", "חשבון א"]) expect(text).not.toContain(hidden);
    expect(JSON.stringify(live)).toContain("סוד");
    expect(seen.sections[1].accounts.find((a) => a.accountKey === "ג")?.cells[at].note).toBe("חסרה חשבונית");
  });

  it("keeps the marks missing, not OK and manual, and every amount", () => {
    const marks = seen.sections[1].accounts.map((a) => [a.accountKey, a.cells[at].mark]);
    expect(Object.fromEntries(marks)).toEqual({ א: null, ב: "problem", ג: "manual", ד: "missing" });
    expect(seen.totals).toEqual(live.totals);
  });

  it("opens only rows the report has", () => {
    expect(rowAccounts(seen, { accountKey: "ב" })).toEqual(["ב"]);
    expect(rowAccounts(seen, { sectionId: "revenue" })).toEqual(["ה"]);
    expect(rowAccounts(seen, { accountKey: "אחר" })).toBeNull();
    expect(rowAccounts(seen, { sectionId: "food" })).toBeNull();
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
