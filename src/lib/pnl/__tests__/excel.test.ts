import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import { buildReport } from "@/lib/pnl/build-report";
import { reportWorkbook } from "@/lib/pnl/excel";
import { EXPORT_VIEW } from "@/lib/pnl/months";

const report = buildReport({
  month: "2026-02",
  view: EXPORT_VIEW,
  flagUntil: "2026-12",
  settings: [],
  sections: [
    { id: "revenue", name: "הכנסות", kind: "revenue", position: 1, defaultOpen: true },
    { id: "food", name: "עלות מזון", kind: "cost", position: 2, defaultOpen: false },
  ],
  sortCodeSections: new Map([[700, "revenue"], [710, "food"]]),
  accounts: [
    { accountKey: "ה", name: "הכנסות מסעדה", displayName: null, sortCode: 700, sectionId: null },
    { accountKey: "ב", name: "קניות בשר", displayName: "בשר", sortCode: 710, sectionId: null },
  ],
  amounts: [
    { accountKey: "ה", month: "2026-01", amount: 1000 },
    { accountKey: "ה", month: "2026-02", amount: 2000 },
    { accountKey: "ב", month: "2026-02", amount: -500.55 },
  ],
});

/** Read back from the bytes Reut downloads, not from the object we built. */
function sheetOf(bytes: Uint8Array) {
  const book = XLSX.read(bytes, { type: "array", cellNF: true, cellStyles: true });
  const sheet = book.Sheets[book.SheetNames[0]];
  return { book, sheet, rows: XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null }) };
}

describe("reportWorkbook", () => {
  const { book, sheet, rows } = sheetOf(reportWorkbook(report, "קינג קונג ביג"));

  it("opens right to left, titled with the company and the period", () => {
    expect(book.Workbook?.Views?.[0]?.RTL).toBe(true);
    expect(rows[0][0]).toBe("רווח והפסד · קינג קונג ביג · ינואר 2026 עד פברואר 2026");
  });

  it("gives each month an amount and a percent column, then the year so far", () => {
    expect(rows[2]).toEqual(["שורה", "ינואר 2026", "%", "פברואר 2026", "%", "מצטבר 2026", "%"]);
  });

  it("lists sections, their accounts under them, and the totals", () => {
    expect(rows.slice(3).map((r) => r[0])).toEqual([
      "הכנסות", "הכנסות מסעדה", "עלות מזון", "בשר", "סה\"כ הכנסות", "סה\"כ הוצאות", "רווח",
    ]);
    expect(rows[5]).toEqual(["עלות מזון", 0, null, 500.55, 500.55 / 2000, 500.55, 500.55 / 3000]);
    expect(rows.at(-1)?.slice(3, 5)).toEqual([1499.45, 1499.45 / 2000]);
  });

  it("keeps amounts and percents as numbers with a display format", () => {
    expect(sheet.D6).toMatchObject({ t: "n", z: "#,##0" });
    expect(sheet.E6).toMatchObject({ t: "n", z: "0.0%" });
  });

  it("groups each section's accounts, folded where the report folds them", () => {
    const levels = (sheet["!rows"] ?? []).map((r) => [r?.level ?? 0, Boolean(r?.hidden)]);
    expect(levels[4]).toEqual([1, false]);
    expect(levels[6]).toEqual([1, true]);
    expect(levels[5]?.[0] ?? 0).toBe(0);
  });

  it("leaves the percent empty in a month with no revenue", () => {
    const empty = buildReport({
      month: "2026-01", view: EXPORT_VIEW,
  flagUntil: "2026-12",
  settings: [], sections: [], sortCodeSections: new Map(), accounts: [],
      amounts: [{ accountKey: "x", month: "2026-01", amount: -10 }],
    });
    expect(sheetOf(reportWorkbook(empty, "א")).rows[3].slice(1, 3)).toEqual([10, null]);
  });

  it("tells which months hold a manual amount, and keeps her note out of the file", () => {
    const manual = buildReport({
      month: "2026-01", view: EXPORT_VIEW, flagUntil: "2026-12", sections: [], sortCodeSections: new Map(), accounts: [],
      amounts: [{ accountKey: "x", month: "2026-01", amount: -10 }],
      settings: [{ accountKey: "x", month: "2026-01", manualAmount: -20, checked: false, problem: false, note: "לברר", ledgerAmount: -10 }],
    });
    const out = sheetOf(reportWorkbook(manual, "א")).rows;
    expect(out[2].at(-1)).toBe("הערות");
    expect(out[4][1]).toBe(20);
    expect(out[4].at(-1)).toBe("ינואר 2026: סכום ידני");
    expect(JSON.stringify(out)).not.toContain("לברר");
  });

  it("writes the purchases line between the suppliers and the stock", () => {
    const food = buildReport({
      month: "2026-01", view: EXPORT_VIEW, flagUntil: "2026-12", settings: [],
      sections: [{ id: "food", name: "עלות מזון", kind: "cost", position: 1, defaultOpen: false }],
      sortCodeSections: new Map([[710, "food"], [711, "food"]]),
      accounts: [
        { accountKey: "ב", name: "בשר", displayName: null, sortCode: 710, sectionId: null },
        { accountKey: "מ", name: "מלאי סגירה", displayName: null, sortCode: 711, sectionId: null },
      ],
      amounts: [{ accountKey: "ב", month: "2026-01", amount: -400 }, { accountKey: "מ", month: "2026-01", amount: 100 }],
    });
    const out = sheetOf(reportWorkbook(food, "א")).rows.slice(3, 7).map((r) => r.slice(0, 2));
    expect(out).toEqual([["עלות מזון", 300], ["בשר", 400], ['סה"כ קניות', 400], ["מלאי סגירה", -100]]);
  });

  it("never lets an account name run as a formula", () => {
    const tricky = buildReport({
      month: "2026-01", view: EXPORT_VIEW,
  flagUntil: "2026-12",
  settings: [], sections: [], sortCodeSections: new Map(),
      accounts: [{ accountKey: "x", name: "=1+1", displayName: null, sortCode: null, sectionId: null }],
      amounts: [{ accountKey: "x", month: "2026-01", amount: -10 }],
    });
    const cell = sheetOf(reportWorkbook(tricky, "א")).sheet.A5;
    expect(cell).toMatchObject({ t: "s", v: "=1+1" });
    expect(cell.f).toBeUndefined();
  });
});
