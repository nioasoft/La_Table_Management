"use client";

import { ChevronDown, ChevronsDownUp } from "lucide-react";
import { Fragment, useState } from "react";

import { Button } from "@/components/ui/button";
import type { AccountCell, Cell, PnlReport, ReportAccount, ReportSection } from "@/lib/pnl/build-report";
import { columnLabel } from "@/lib/pnl/columns";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatAmount, formatShare, formatTarget } from "@/lib/pnl/format";
import { cn } from "@/lib/utils";

import { CellEditor } from "./cell-editor";
import { ABOVE_TARGET_STYLE, MARK_STYLE, MarkLegend } from "./cell-mark";
import { MovementsPanel, type MovementsRow } from "./movements-panel";
import { ReviewBar } from "./review-bar";

type Column = PnlReport["columns"][number];

/** The amount whose movements are open. One at a time keeps the table readable. */
interface OpenCell {
  rowId: string;
  columnKey: string;
}

/** The table's borders are not collapsed (the first column is sticky), so every line is drawn by its cells. */
const LINE = "border-b border-border";
const STICKY = "sticky start-0 z-10 w-44 min-w-44 border-e sm:w-60 sm:min-w-60";

/** Reut checks these in outside software until the system connects to it. */
const CHECKED_ELSEWHERE: ReadonlySet<string> = new Set(["food", "labor"]);

interface AmountCellsProps {
  columns: readonly Column[];
  cells: ReadonlyArray<Cell & Partial<AccountCell>>;
  reportMonth: string;
  className?: string;
  amountClassName?: (cell: Cell) => string | false;
  /** Per column: the share is above the target. */
  overTarget?: readonly boolean[];
  /** Makes every amount a button that opens its movements. */
  drill?: { rowId: string; name: string; open: OpenCell | null; onOpen: (cell: OpenCell | null) => void };
}

/** Numbers align to the start, which in RTL is the right: that is what puts units under units. */
function AmountCells({ columns, cells, reportMonth, className, amountClassName, overTarget, drill }: AmountCellsProps) {
  return columns.map((column, i) => {
    const mark = cells[i].mark ?? null;
    const amount = column.hasData ? formatAmount(cells[i].amount) : "";
    const text = mark === "missing" ? pnlCopy.marks.missing : amount;
    const tint = column.key === reportMonth && "bg-primary/5";
    const isOpen = drill?.open?.rowId === drill?.rowId && drill?.open?.columnKey === column.key;
    return (
      <Fragment key={column.key}>
        <td
          className={cn(LINE, "whitespace-nowrap border-s ps-3 py-1.5 text-start tabular-nums", tint, className, amountClassName?.(cells[i]))}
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
            <span dir="ltr">{text}</span>
          )}
        </td>
        <td className={cn(LINE, "whitespace-nowrap pe-3 ps-2 py-1.5 text-start text-xs tabular-nums text-muted-foreground", tint, className)}>
          <span dir="ltr" className={cn(overTarget?.[i] && cn("rounded px-1 py-0.5 font-semibold", ABOVE_TARGET_STYLE))}>
            {column.hasData ? formatShare(cells[i].share) : ""}
          </span>
        </td>
      </Fragment>
    );
  });
}

interface SharedProps {
  companyId: string;
  canEdit: boolean;
  report: PnlReport;
  open: OpenCell | null;
  onOpen: (cell: OpenCell | null) => void;
}

/** The movements behind the open amount, right under its row. */
function MovementsRowOf({
  companyId,
  canEdit,
  report,
  open,
  onOpen,
  rowId,
  row,
  account,
}: SharedProps & { rowId: string; row: MovementsRow; account?: ReportAccount }) {
  const index = open?.rowId === rowId ? report.columns.findIndex((c) => c.key === open.columnKey) : -1;
  if (index === -1) return null;
  const column = report.columns[index];
  return (
    <tr>
      <td colSpan={1 + report.columns.length * 2} className={cn(LINE, "bg-muted/40 p-0")}>
        <div className="sticky start-0 flex w-fit max-w-[calc(100vw-4rem)] flex-wrap items-start gap-3 p-3 sm:ps-9">
          <MovementsPanel companyId={companyId} row={row} column={column} onClose={() => onOpen(null)} />
          {canEdit && account && column.kind === "month" && (
            <CellEditor
              // A save reloads the report: the form restarts from what was saved.
              key={`${column.key} ${account.cells[index].mark} ${account.cells[index].amount} ${account.cells[index].note}`}
              companyId={companyId}
              accountKey={account.accountKey}
              month={column.months[0]}
              cell={account.cells[index]}
              sign={row.sign}
            />
          )}
        </div>
      </td>
    </tr>
  );
}

function AccountRows({ account, sign, ...shared }: SharedProps & { account: ReportAccount; sign: 1 | -1 }) {
  const rowId = `account:${account.accountKey}`;
  const { report, open, onOpen } = shared;
  const isOpen = open?.rowId === rowId;
  return (
    <>
      <tr className="hover:bg-muted/40">
        <th scope="row" className={cn(LINE, STICKY, "bg-background py-1.5 pe-2 ps-9 text-start font-normal")}>
          {/* Closes whichever month is open; opens the report's own month. */}
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={() => onOpen(isOpen ? null : { rowId, columnKey: report.month })}
            className="cursor-pointer rounded text-start hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            <bdi>{account.name}</bdi>
          </button>
          {account.originalName && (
            <span className="block text-xs text-muted-foreground">{pnlCopy.inHashavshevet(account.originalName)}</span>
          )}
        </th>
        <AmountCells
          columns={report.columns}
          cells={account.cells}
          reportMonth={report.month}
          drill={{ rowId, name: account.name, open, onOpen }}
        />
      </tr>
      <MovementsRowOf {...shared} rowId={rowId} account={account} row={{ target: { accountKey: account.accountKey }, name: account.name, sign }} />
    </>
  );
}

interface SectionRowsProps extends SharedProps {
  section: ReportSection;
  expanded: boolean;
  onToggle: () => void;
}

function SectionRows({ section, expanded, onToggle, ...shared }: SectionRowsProps) {
  const isUnassigned = section.kind === "unassigned";
  const sign = section.kind === "revenue" ? 1 : -1;
  const rowId = `section:${section.id}`;
  const { report, open, onOpen } = shared;
  const accountNames = new Map(section.accounts.map((a) => [a.accountKey, a.name]));
  return (
    <tbody>
      <tr className="font-medium">
        <th scope="rowgroup" className={cn(LINE, STICKY, "bg-muted p-0 text-start font-medium")}>
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={pnlCopy.toggleSection(section.name, expanded)}
            onClick={onToggle}
            className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-start focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground", !expanded && "rotate-90")} aria-hidden="true" />
            <span className={cn(isUnassigned && "text-destructive")}>{section.name}</span>
          </button>
          {section.target != null && (
            <p className="px-3 pb-2 ps-9 text-xs font-normal text-muted-foreground">{pnlCopy.target(formatTarget(section.target))}</p>
          )}
          {CHECKED_ELSEWHERE.has(section.id) && <p className="px-3 pb-2 ps-9 text-xs font-normal text-muted-foreground">{pnlCopy.checkElsewhere}</p>}
          {isUnassigned && <p className="px-3 pb-2 ps-9 text-xs font-normal text-muted-foreground">{pnlCopy.unassignedHint}</p>}
        </th>
        <AmountCells
          columns={report.columns}
          cells={section.cells}
          reportMonth={report.month}
          className="bg-muted"
          overTarget={section.overTarget}
          drill={{ rowId, name: section.name, open, onOpen }}
        />
      </tr>
      <MovementsRowOf {...shared} rowId={rowId} row={{ target: { sectionId: section.id }, name: section.name, sign, accountNames }} />
      {expanded &&
        section.accounts.map((account, i) => (
          <Fragment key={account.accountKey}>
            <AccountRows {...shared} account={account} sign={sign} />
            {section.subtotal?.count === i + 1 && (
              <tr className="font-bold">
                <th scope="row" className={cn(LINE, STICKY, "border-y-2 bg-muted py-2 pe-2 ps-9 text-start font-bold")}>
                  {pnlCopy.totalPurchases}
                </th>
                <AmountCells columns={report.columns} cells={section.subtotal.cells} reportMonth={report.month} className="border-y-2 bg-muted" />
              </tr>
            )}
          </Fragment>
        ))}
    </tbody>
  );
}

function TotalRow({ report, label, cells, strong }: { report: PnlReport; label: string; cells: readonly Cell[]; strong?: boolean }) {
  return (
    <tr className={strong ? "text-base font-bold" : "font-medium"}>
      <th scope="row" className={cn(LINE, STICKY, "bg-background px-3 py-2 text-start")}>
        {label}
      </th>
      <AmountCells
        columns={report.columns}
        cells={cells}
        reportMonth={report.month}
        amountClassName={(cell) => strong === true && cell.amount < 0 && "text-destructive"}
      />
    </tr>
  );
}

/** Sections fold into one row; any amount opens the movements behind it. */
export function ReportTable({ companyId, report, canEdit }: { companyId: string; report: PnlReport; canEdit: boolean }) {
  const [open, setOpen] = useState<OpenCell | null>(null);
  /** Only the sections she opened or folded herself; the rest follow their default. */
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  const isExpanded = (section: ReportSection) => toggled.get(section.id) ?? section.defaultOpen;
  const setExpanded = (id: string, on: boolean) => setToggled(new Map(toggled).set(id, on));
  const isAllClosed = open === null && !report.sections.some(isExpanded);
  const closeAll = () => {
    setOpen(null);
    setToggled(new Map(report.sections.map((s) => [s.id, false])));
  };
  return (
    <div className="space-y-3">
      <ReviewBar
        companyId={companyId}
        canEdit={canEdit}
        report={report}
        onPick={(sectionId, accountKey) => {
          setExpanded(sectionId, true);
          setOpen(accountKey === null ? null : { rowId: `account:${accountKey}`, columnKey: report.month });
        }}
      />
      <MarkLegend />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="button" size="sm" variant="outline" disabled={isAllClosed} onClick={closeAll}>
          <ChevronsDownUp aria-hidden="true" />
          {pnlCopy.closeAll}
        </Button>
        <p className="text-sm text-muted-foreground">{pnlCopy.movementsHint}</p>
      </div>
      <div className="w-fit max-w-full overflow-x-auto rounded-lg border" tabIndex={0} role="region" aria-label={pnlCopy.pageTitle}>
        <table className="border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th scope="col" className={cn(LINE, STICKY, "bg-background px-3 py-2 text-start font-medium")}>
                {pnlCopy.lineColumn}
              </th>
              {report.columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  colSpan={2}
                  className={cn(
                    LINE,
                    "whitespace-nowrap border-s px-3 py-2 text-start font-medium",
                    column.key === report.month && "bg-primary/5 text-foreground"
                  )}
                >
                  {columnLabel(column)}
                  {column.kind === "prevYear" && <span className="ms-1">({pnlCopy.lastYearTag})</span>}
                </th>
              ))}
            </tr>
          </thead>
          {report.sections.map((section) => (
            <SectionRows
              key={section.id}
              section={section}
              expanded={isExpanded(section)}
              onToggle={() => setExpanded(section.id, !isExpanded(section))}
              companyId={companyId}
              canEdit={canEdit}
              report={report}
              open={open}
              onOpen={setOpen}
            />
          ))}
          <tbody>
            <TotalRow report={report} label={pnlCopy.totalRevenue} cells={report.totals.revenue} />
            <TotalRow report={report} label={pnlCopy.totalExpenses} cells={report.totals.expenses} />
            <TotalRow report={report} label={pnlCopy.profit} cells={report.totals.profit} strong />
          </tbody>
        </table>
      </div>
    </div>
  );
}
