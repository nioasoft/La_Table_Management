import type { AccountCell, PnlReport, ReportSection } from "./build-report";
import { reportColumns, type ReportView } from "./months";

/**
 * What a view-only user gets of an approved month: the report as it was when Reut approved it,
 * without what she keeps to herself. Pure functions; the frozen copy is stored by data-access/pnl-publication.
 */

/** The columns an approved report is stored with: every one a viewer can choose to see. */
export const PUBLISHED_VIEW: ReportView = { span: "12", lastYear: true, ytd: true };

/** Never leave the office: her notes (but why an amount is manual, she wants read), that she checked something, what a manual amount replaced, her names' originals, a lease's terms. */
const viewerCell = ({ amount, share, mark, note }: AccountCell): AccountCell => ({
  amount,
  share,
  mark: mark === "checked" ? null : mark,
  ledger: amount,
  note: mark === "manual" ? note : null,
  replaced: null,
  rent: null,
});

export function viewerReport(report: PnlReport): PnlReport {
  return {
    month: report.month,
    view: report.view,
    columns: report.columns,
    sections: report.sections.map((section) => ({
      id: section.id,
      name: section.name,
      kind: section.kind,
      defaultOpen: section.defaultOpen,
      target: section.target ?? null,
      cells: section.cells,
      overTarget: section.overTarget,
      subtotal: section.subtotal,
      groups: section.groups,
      accounts: section.accounts.map((account) => ({
        accountKey: account.accountKey,
        name: account.name,
        originalName: null,
        sortCode: account.sortCode,
        groupId: account.groupId,
        rentTerms: null,
        cells: account.cells.map(viewerCell),
      })),
    })),
    totals: report.totals,
  };
}

/** The approved report with only the columns of `view`, and only the rows that have something in them. */
export function narrowReport(report: PnlReport, view: ReportView): PnlReport {
  const wanted = new Set(reportColumns(report.month, view).map((c) => c.key));
  const kept = report.columns.flatMap((c, i) => (wanted.has(c.key) ? [i] : []));
  const pick = <T,>(cells: readonly T[]): T[] => kept.map((i) => cells[i]);
  const narrow = (section: ReportSection): ReportSection => {
    const rows = section.accounts.map((account) => ({ ...account, cells: pick(account.cells) }));
    const isShown = rows.map((row) => row.cells.some((c) => c.amount !== 0 || c.mark !== null || c.note !== null));
    const accounts = rows.filter((_, i) => isShown[i]);
    const count = isShown.slice(0, section.subtotal?.count ?? 0).filter(Boolean).length;
    return {
      ...section,
      accounts,
      cells: pick(section.cells),
      overTarget: pick(section.overTarget),
      groups: section.groups.filter((g) => accounts.some((a) => a.groupId === g.id)).map((g) => ({ ...g, cells: pick(g.cells) })),
      subtotal: section.subtotal && count > 0 && count < accounts.length ? { count, cells: pick(section.subtotal.cells) } : null,
    };
  };
  return {
    ...report,
    view,
    columns: pick(report.columns),
    sections: report.sections.map(narrow).filter((s) => s.accounts.length > 0),
    totals: { revenue: pick(report.totals.revenue), expenses: pick(report.totals.expenses), profit: pick(report.totals.profit) },
  };
}

/** What a reader would notice. An array, because the database does not keep the order of an object's keys. */
const visible = (report: PnlReport): string =>
  JSON.stringify([
    report.columns.map((c) => [c.key, c.hasData]),
    report.sections.map((s) => [s.id, s.name, s.target ?? null, s.overTarget, s.accounts.map((a) => [a.accountKey, a.name, a.cells.map((c) => [c.amount, c.mark, c.note])])]),
  ]);

/** True when approving again would show something else. `approved` is a stored viewer copy, `live` any report of the same view. */
export const changedSince = (approved: PnlReport, live: PnlReport): boolean => visible(approved) !== visible(viewerReport(live));

export const accountKeysOf = (report: PnlReport): string[] => report.sections.flatMap((s) => s.accounts.map((a) => a.accountKey));

/** The accounts behind one row of an approved report; null when it has no such row. */
export function rowAccounts(report: PnlReport, row: { accountKey?: string; sectionId?: string }): string[] | null {
  if (row.accountKey !== undefined) return accountKeysOf(report).includes(row.accountKey) ? [row.accountKey] : null;
  return report.sections.find((s) => s.id === row.sectionId)?.accounts.map((a) => a.accountKey) ?? null;
}
