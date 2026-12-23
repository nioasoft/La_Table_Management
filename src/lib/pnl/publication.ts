import type { AccountCell, PnlReport } from "./build-report";
import { DEFAULT_VIEW, type ReportView } from "./months";

/**
 * What a view-only user gets of an approved month: the report as it was when Reut approved it,
 * without what she keeps to herself. Pure functions; the frozen copy is stored by data-access/pnl-publication.
 */

/** The columns of an approved report: the months before it, last year and the year so far. */
export const PUBLISHED_VIEW: ReportView = DEFAULT_VIEW;

/** Never leave the office: her notes (but why an amount is manual, she wants read), that she checked something, what a manual amount replaced, her names' originals, her targets. */
const viewerCell = ({ amount, share, mark, note }: AccountCell): AccountCell => ({
  amount,
  share,
  mark: mark === "checked" ? null : mark,
  ledger: amount,
  note: mark === "manual" ? note : null,
  replaced: null,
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
      target: null,
      cells: section.cells,
      overTarget: section.cells.map(() => false),
      subtotal: section.subtotal,
      groups: section.groups,
      accounts: section.accounts.map((account) => ({
        accountKey: account.accountKey,
        name: account.name,
        originalName: null,
        sortCode: account.sortCode,
        groupId: account.groupId,
        cells: account.cells.map(viewerCell),
      })),
    })),
    totals: report.totals,
  };
}

/** What a reader would notice. An array, because the database does not keep the order of an object's keys. */
const visible = (report: PnlReport): string =>
  JSON.stringify([
    report.columns.map((c) => [c.key, c.hasData]),
    report.sections.map((s) => [s.id, s.name, s.accounts.map((a) => [a.accountKey, a.name, a.cells.map((c) => [c.amount, c.mark, c.note])])]),
  ]);

/** True when approving again would show something else. `approved` is a stored viewer copy, `live` any report of the same view. */
export const changedSince = (approved: PnlReport, live: PnlReport): boolean => visible(approved) !== visible(viewerReport(live));

export const accountKeysOf = (report: PnlReport): string[] => report.sections.flatMap((s) => s.accounts.map((a) => a.accountKey));

/** The accounts behind one row of an approved report; null when it has no such row. */
export function rowAccounts(report: PnlReport, row: { accountKey?: string; sectionId?: string }): string[] | null {
  if (row.accountKey !== undefined) return accountKeysOf(report).includes(row.accountKey) ? [row.accountKey] : null;
  return report.sections.find((s) => s.id === row.sectionId)?.accounts.map((a) => a.accountKey) ?? null;
}
