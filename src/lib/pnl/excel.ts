import * as XLSX from "xlsx";

import type { Cell, PnlReport, ReportSection } from "./build-report";
import { columnLabel } from "./columns";
import { pnlCopy } from "./copy";
import { monthLabel } from "./months";

/**
 * The downloaded report: every month with an amount and a percent column, like
 * the sheet Reut keeps by hand, with each section's accounts grouped under it.
 */

const AMOUNT_FORMAT = "#,##0";
const PERCENT_FORMAT = "0.0%";
/** Title, blank line, column headers. */
const HEADER_ROWS = 3;

interface SheetRow {
  label: string;
  cells: readonly Cell[];
  notes?: string;
  /** Under its section, or one deeper under its department: grouped, and hidden when what holds it is folded. */
  nested?: { hidden: boolean; level: 1 | 2 };
}

/** Which months hold a number that is not Hashavshevet's. Her own notes stay on the screen: this file goes to the owners. */
const ownAmounts = (report: PnlReport, cells: ReportSection["accounts"][number]["cells"]): string =>
  report.columns.flatMap((c, i) => {
    const { mark } = cells[i];
    return mark === "manual" || mark === "calculated" ? [pnlCopy.ownAmountIn(monthLabel(c.months[0]), mark)] : [];
  }).join(", ");

function sectionRows(report: PnlReport, section: ReportSection): SheetRow[] {
  const nested = { hidden: !section.defaultOpen, level: 1 } as const;
  const accounts = section.accounts.flatMap((a, i): SheetRow[] => {
    const row = { label: a.name, cells: a.cells, notes: ownAmounts(report, a.cells) };
    if (a.groupId === null) return [{ ...row, nested }];
    const group = section.accounts[i - 1]?.groupId === a.groupId ? undefined : section.groups.find((g) => g.id === a.groupId);
    return [...(group ? [{ label: group.name, cells: group.cells, nested }] : []), { ...row, nested: { hidden: true, level: 2 } }];
  });
  if (section.subtotal) accounts.splice(section.subtotal.count, 0, { label: pnlCopy.totalPurchases, cells: section.subtotal.cells, nested });
  return [{ label: section.name, cells: section.cells }, ...accounts];
}

const bodyRows = (report: PnlReport): SheetRow[] => [
  ...report.sections.flatMap((s) => sectionRows(report, s)),
  { label: pnlCopy.totalExpenses, cells: report.totals.expenses },
  { label: pnlCopy.profit, cells: report.totals.profit },
];

const numberCell = (value: number, format: string): XLSX.CellObject => ({ t: "n", v: value, z: format });

function sheetTitle(report: PnlReport, companyName: string): string {
  const months = report.columns.filter((c) => c.kind === "month").map((c) => monthLabel(c.months[0]));
  const period = months.length > 1 ? pnlCopy.monthRange(months[0], months[months.length - 1]) : months[0];
  return [pnlCopy.pageTitle, companyName, period].join(" · ");
}

export function reportWorkbook(report: PnlReport, companyName: string): Uint8Array {
  const rows = bodyRows(report);
  const hasNotes = rows.some((row) => row.notes);
  const sheet = XLSX.utils.aoa_to_sheet([
    [sheetTitle(report, companyName)],
    [],
    [pnlCopy.lineColumn, ...report.columns.flatMap((c) => [columnLabel(c), "%"]), ...(hasNotes ? [pnlCopy.notesColumn] : [])],
    // A text cell, never a formula: the label is whatever the account is called in Hashavshevet.
    ...rows.map((row) => [
      { t: "s", v: row.label } satisfies XLSX.CellObject,
      ...row.cells.flatMap((c) => [
        numberCell(c.amount, AMOUNT_FORMAT),
        c.share === null ? null : numberCell(c.share, PERCENT_FORMAT),
      ]),
      ...(row.notes ? [{ t: "s", v: row.notes } satisfies XLSX.CellObject] : []),
    ]),
  ]);

  sheet["!cols"] = [{ wch: 34 }, ...report.columns.flatMap(() => [{ wch: 14 }, { wch: 8 }]), ...(hasNotes ? [{ wch: 40 }] : [])];
  sheet["!rows"] = [
    ...Array.from({ length: HEADER_ROWS }, () => ({})),
    ...rows.map((row) => (row.nested ? { level: row.nested.level, hidden: row.nested.hidden } : {})),
  ];
  // The section's own row sits above its accounts.
  sheet["!outline"] = { above: true };

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, pnlCopy.pageTitle);
  book.Workbook = { Views: [{ RTL: true }] };
  return XLSX.write(book, { type: "array", bookType: "xlsx" }) as Uint8Array;
}
