import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import { buildReport, type ReportInput } from "@/lib/pnl/build-report";
import { reportWorkbook } from "@/lib/pnl/excel";
import { departmentOf } from "@/lib/pnl/departments";
import { EXPORT_VIEW } from "@/lib/pnl/months";

describe("departmentOf", () => {
  it.each([
    ["הוצאות שכר עבודה מטבח", "מטבח"],
    ['ב"ל מטבח', "מטבח"],
    ["שכר עבודה מפרעה מלצר", "מלצרים"],
    ["הוצאות ביטוח לאומי צ'קר", "צ'קרים"],
    ["הוצאות בל צקר", "צ'קרים"],
    ['שכ"ע משלוחן', "שליחים"],
    ["שכע מנהל משמרת", "הנהלה"],
    ["הוצ שכע הנהלה", "הנהלה"],
    ["שכע ברמנים", "ברמנים"],
    ["שכר עבודה", "שכ\"ע כללי"],
    ["הוצאות מס מעסיקים", "שכ\"ע כללי"],
    ["דלק", "שכ\"ע כללי"],
    ["הוצאות גמל", "שכ\"ע כללי"],
    ["הוצאות גמל מטבח", "מטבח"],
    ["אחזקת רכב ודלק", "בעלים"],
    ["השכרת רכב", "בעלים"],
    ["עובדי קבלן", "שכ\"ע קבלני משנה"],
    ['הכנסות ב"ח קבלני משנה', "שכ\"ע קבלני משנה"],
    ["שווי הכנסות זקופות בחובה", "שכ\"ע כללי"],
    ["שווי זקופות זכות", "שכ\"ע כללי"],
  ])("%s belongs to %s", (name, department) => {
    expect(departmentOf(name)?.name).toBe(department);
  });

  it.each(['שכ"ע מילואים'])(
    "%s belongs to none",
    (name) => {
      expect(departmentOf(name)).toBeNull();
    }
  );
});

const account = (accountKey: string, name: string, sortCode: number) => ({ accountKey, name, displayName: null, sortCode, sectionId: null });
const amount = (accountKey: string, value: number, month = "2026-01") => ({ accountKey, month, amount: value });

const input: ReportInput = {
  month: "2026-01",
  view: EXPORT_VIEW,
  flagUntil: "2026-12",
  settings: [],
  sections: [
    { id: "revenue", name: "הכנסות", kind: "revenue", position: 1, defaultOpen: true },
    { id: "labor", name: "עלות מעביד", kind: "cost", position: 3, defaultOpen: false },
    { id: "rent", name: "שכירות", kind: "expense", position: 4, defaultOpen: false },
  ],
  sortCodeSections: new Map([[700, "revenue"], [720, "labor"], [721, "labor"], [722, "labor"], [724, "labor"], [730, "rent"]]),
  accounts: [
    account("ה", "הכנסות", 700),
    account("דלק", 'שכ"ע מילואים', 720),
    account("שכע מטבח", "שכר עבודה מטבח", 721),
    account("שכע ברמן", "שכע ברמנים", 722),
    account("הבל מטבח", "ב\"ל מטבח", 724),
    account("שכירות", "שכירות מטבח מרכזי", 730),
  ],
  amounts: [
    amount("ה", 1000),
    amount("דלק", -10),
    amount("שכע מטבח", -100),
    amount("שכע ברמן", -50),
    amount("הבל מטבח", -20.5),
    amount("שכירות", -30),
  ],
};

describe("labor cost by department", () => {
  const report = buildReport(input);
  const labor = report.sections.find((s) => s.id === "labor");

  it("adds a department's accounts into one line and keeps them together under it", () => {
    expect(labor?.groups.map((g) => [g.name, g.cells[0].amount, g.cells[0].share])).toEqual([
      ["מטבח", 120.5, 0.1205],
      ["ברמנים", 50, 0.05],
    ]);
    expect(labor?.accounts.map((a) => [a.accountKey, a.groupId])).toEqual([
      ["דלק", null],
      ["שכע מטבח", "kitchen"],
      ["הבל מטבח", "kitchen"],
      ["שכע ברמן", "bar"],
    ]);
  });

  it("changes no total, and no other section", () => {
    expect(labor?.cells[0].amount).toBe(180.5);
    const rent = report.sections.find((s) => s.id === "rent");
    expect(rent?.groups).toEqual([]);
    expect(rent?.accounts[0].groupId).toBeNull();
  });

  it("shows on the department that one of its accounts needs a look", () => {
    const months = ["2025-10", "2025-11", "2025-12"];
    const withGap = buildReport({ ...input, amounts: [...input.amounts, ...months.map((m) => amount("גמל מטבח", -40, m))], accounts: [...input.accounts, account("גמל מטבח", "גמל מטבח", 721)] });
    const groups = withGap.sections.find((s) => s.id === "labor")?.groups;
    expect(groups?.map((g) => g.cells[0].flag)).toEqual([null, null]);
    const big = buildReport({ ...input, amounts: [...input.amounts, ...months.map((m) => amount("גמל מטבח", -400, m))], accounts: [...input.accounts, account("גמל מטבח", "גמל מטבח", 721)] });
    expect(big.sections.find((s) => s.id === "labor")?.groups.map((g) => g.cells[0].flag)).toEqual(["missing", null]);
  });
});

describe("the Excel file", () => {
  it("puts each department on its own line, with its accounts folded one level deeper", () => {
    const book = XLSX.read(reportWorkbook(buildReport(input), "מסעדה"), { type: "array", cellStyles: true });
    const sheet = book.Sheets[book.SheetNames[0]];
    const labels = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null }).map((r) => r[0]);
    const levelOf = (label: string) => sheet["!rows"]?.[labels.indexOf(label)]?.level ?? 0;
    expect(labels.slice(5, 12)).toEqual(["עלות מעביד", 'שכ"ע מילואים', "מטבח", "שכר עבודה מטבח", 'ב"ל מטבח', "ברמנים", "שכע ברמנים"]);
    expect(["עלות מעביד", 'שכ"ע מילואים', "מטבח", "שכר עבודה מטבח"].map(levelOf)).toEqual([0, 1, 1, 2]);
  });
});
