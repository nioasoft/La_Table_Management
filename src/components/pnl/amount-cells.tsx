import { Fragment } from "react";

import type { AccountCell, Cell, OpenFlag, PnlReport } from "@/lib/pnl/build-report";
import { columnLabel } from "@/lib/pnl/columns";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatAmount, formatChange, formatShare } from "@/lib/pnl/format";
import { yearChange } from "@/lib/pnl/year-change";
import { cn } from "@/lib/utils";

import { ABOVE_TARGET_STYLE, MARK_STYLE } from "./cell-mark";

/** The amount whose movements are open. One at a time keeps the table readable. */
export interface OpenCell {
  rowId: string;
  columnKey: string;
}

/** The table's borders are not collapsed (the first column is sticky), so every line is drawn by its cells. */
export const LINE = "border-b border-border";
/** Narrow on a phone, also on its side: there every bit goes to the months. */
export const STICKY = "sticky start-0 z-10 w-40 min-w-40 border-e sm:pointer-fine:w-60 sm:pointer-fine:min-w-60";
/** The report month stands out by a frame around a clean column, not by a color: colors are for the marks. */
export const MONTH_START = "border-s-2 border-s-foreground/70 bg-background";
export const MONTH_END = "border-e-2 border-e-foreground/70 bg-background";

interface AmountCellsProps {
  columns: PnlReport["columns"];
  cells: ReadonlyArray<Cell & Partial<AccountCell> & { flag?: OpenFlag | null }>;
  reportMonth: string;
  className?: string;
  amountClassName?: (cell: Cell) => string | false;
  /** Added to the report month's two cells. */
  monthClassName?: (cell: Cell) => string;
  /** Per column: the share is above the target. */
  overTarget?: readonly boolean[];
  /** Makes every amount a button that opens its movements. */
  drill?: { rowId: string; name: string; open: OpenCell | null; onOpen: (cell: OpenCell | null) => void };
}

/** The line's name, two cells for every column, and last year's change. */
export const tableWidth = (columns: PnlReport["columns"]): number => 1 + columns.length * 2 + columns.filter((c) => c.kind === "prevYear").length;

/** Numbers align to the start, which in RTL is the right: that is what puts units under units. */
export function AmountCells({ columns, cells, reportMonth, className, amountClassName, monthClassName, overTarget, drill }: AmountCellsProps) {
  return columns.map((column, i) => {
    const mark = cells[i].mark ?? null;
    const flag = cells[i].flag ?? null;
    const amount = column.hasData ? formatAmount(cells[i].amount) : "";
    const text = mark === "missing" ? pnlCopy.marks.missing : amount;
    const isReportMonth = column.key === reportMonth;
    const ownClass = isReportMonth && monthClassName?.(cells[i]);
    const isOpen = drill?.open?.rowId === drill?.rowId && drill?.open?.columnKey === column.key;
    return (
      <Fragment key={column.key}>
        <td
          className={cn(LINE, "whitespace-nowrap border-s ps-3 py-1.5 text-start tabular-nums", className, amountClassName?.(cells[i]), isReportMonth && MONTH_START, ownClass)}
        >
          {drill && text ? (
            <button
              type="button"
              dir="ltr"
              aria-expanded={isOpen}
              title={[mark && pnlCopy.markHints[mark], cells[i].note].filter(Boolean).join(". ") || undefined}
              aria-label={`${[text, mark && mark !== "missing" && pnlCopy.marks[mark]].filter(Boolean).join(" ")}. ${pnlCopy.openMovements(drill.name, columnLabel(column))}`}
              onClick={() => drill.onOpen(isOpen ? null : { rowId: drill.rowId, columnKey: column.key })}
              className={cn(
                "-mx-1 cursor-pointer rounded px-1 underline decoration-muted-foreground/40 decoration-dotted underline-offset-4 hover:bg-primary/10 hover:decoration-solid focus-visible:outline-2 focus-visible:outline-ring",
                mark && MARK_STYLE[mark],
                isOpen && "bg-primary text-primary-foreground no-underline hover:bg-primary"
              )}
            >
              {text}
              {cells[i].note && <span aria-hidden="true">*</span>}
            </button>
          ) : (
            <span dir="ltr" title={flag ? pnlCopy.flagInside(pnlCopy.marks[flag]) : undefined} className={cn(flag && cn("-mx-1 rounded px-1", MARK_STYLE[flag]))}>
              {text}
              {flag && <span className="sr-only"> {pnlCopy.flagInside(pnlCopy.marks[flag])}</span>}
            </span>
          )}
        </td>
        <td className={cn(LINE, "whitespace-nowrap pe-3 ps-2 py-1.5 text-start tabular-nums text-muted-foreground", className, isReportMonth && MONTH_END, ownClass, "text-xs")}>
          <span dir="ltr" className={cn(overTarget?.[i] && cn("rounded px-1 py-0.5 font-semibold", ABOVE_TARGET_STYLE))}>
            {column.hasData ? formatShare(cells[i].share) : ""}
          </span>
        </td>
        {column.kind === "prevYear" && (
          <td className={cn(LINE, "whitespace-nowrap border-s px-3 py-1.5 text-start text-xs tabular-nums", className)}>
            <span dir="ltr">{formatChange(yearChange({ columns, month: reportMonth }, cells))}</span>
          </td>
        )}
      </Fragment>
    );
  });
}
