import type { Cell, PnlReport } from "./build-report";

/**
 * How much the report month moved against the same month last year, 0.12 = up 12%.
 * null when a percent would say nothing: no amount on either side, or a loss or
 * credit last year to grow from.
 */
export function yearChange({ columns, month }: Pick<PnlReport, "columns" | "month">, cells: readonly Cell[]): number | null {
  const now = columns.findIndex((c) => c.key === month);
  const before = columns.findIndex((c) => c.kind === "prevYear");
  if (now === -1 || before === -1) return null;
  const base = cells[before].amount;
  return base <= 0 || cells[now].amount === 0 ? null : cells[now].amount / base - 1;
}
