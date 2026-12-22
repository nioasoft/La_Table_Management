"use client";

import { ChevronDown } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";

import type { Cell, PnlReport, ReportAccount, ReportSection } from "@/lib/pnl/build-report";
import { columnLabel } from "@/lib/pnl/columns";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatAmount, formatShare } from "@/lib/pnl/format";
import { monthLabel } from "@/lib/pnl/months";
import { cn } from "@/lib/utils";

import { MovementsPanel } from "./movements-panel";

type Column = PnlReport["columns"][number];

/** The cell whose movements are open. One at a time keeps the table readable. */
interface OpenCell {
  accountKey: string;
  month: string;
}

const STICKY = "sticky start-0 z-10 w-44 min-w-44 border-e sm:w-60 sm:min-w-60";

/** Numbers align to the start, which in RTL is the right: that is what puts units under units. */
interface AmountCellsProps {
  columns: readonly Column[];
  cells: readonly Cell[];
  reportMonth: string;
  className?: string;
  /** Renders the amount, e.g. as a button that opens its movements. */
  amount?: (column: Column, text: string) => ReactNode;
}

function AmountCells({ columns, cells, reportMonth, className, amount }: AmountCellsProps) {
  return columns.map((column, i) => {
    const text = column.hasData ? formatAmount(cells[i].amount) : "";
    const tint = column.key === reportMonth && "bg-primary/5";
    return (
      <Fragment key={column.key}>
        <td className={cn("whitespace-nowrap border-s ps-3 py-1.5 text-start tabular-nums", tint, className)}>
          {amount && text ? amount(column, text) : <span dir="ltr">{text}</span>}
        </td>
        <td className={cn("whitespace-nowrap pe-3 ps-2 py-1.5 text-start text-xs tabular-nums text-muted-foreground", tint)}>
          <span dir="ltr">{column.hasData ? formatShare(cells[i].share) : ""}</span>
        </td>
      </Fragment>
    );
  });
}

interface AccountRowsProps {
  companyId: string;
  report: PnlReport;
  account: ReportAccount;
  sign: 1 | -1;
  open: OpenCell | null;
  onOpen: (cell: OpenCell | null) => void;
}

function AccountRows({ companyId, report, account, sign, open, onOpen }: AccountRowsProps) {
  const openMonth = open?.accountKey === account.accountKey ? open.month : null;
  return (
    <>
      <tr className="border-t border-border/60 hover:bg-muted/40">
        <th scope="row" className={cn(STICKY, "bg-background py-1.5 pe-2 ps-9 text-start font-normal")}>
          <bdi>{account.name}</bdi>
          {account.originalName && (
            <span className="block text-xs text-muted-foreground">{pnlCopy.inHashavshevet(account.originalName)}</span>
          )}
        </th>
        <AmountCells
          columns={report.columns}
          cells={account.cells}
          reportMonth={report.month}
          amount={(column, text) => {
            const month = column.months[0];
            if (column.kind === "ytd") return <span dir="ltr">{text}</span>;
            const isOpen = openMonth === month;
            return (
              <button
                type="button"
                dir="ltr"
                aria-expanded={isOpen}
                aria-label={`${text}. ${pnlCopy.openMovements(account.name, monthLabel(month))}`}
                onClick={() => onOpen(isOpen ? null : { accountKey: account.accountKey, month })}
                className={cn(
                  "-mx-1 cursor-pointer rounded px-1 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring",
                  isOpen && "bg-primary text-primary-foreground"
                )}
              >
                {text}
              </button>
            );
          }}
        />
      </tr>
      {openMonth && (
        <tr>
          <td colSpan={1 + report.columns.length * 2} className="bg-muted/40 p-0">
            <div className="sticky start-0 w-fit max-w-[calc(100vw-4rem)] p-3 ps-9">
              <MovementsPanel
                companyId={companyId}
                accountKey={account.accountKey}
                accountName={account.name}
                month={openMonth}
                sign={sign}
              />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

interface SectionRowsProps extends Omit<AccountRowsProps, "account" | "sign"> {
  section: ReportSection;
}

function SectionRows({ section, ...shared }: SectionRowsProps) {
  const [expanded, setExpanded] = useState(section.defaultOpen);
  const isUnassigned = section.kind === "unassigned";
  return (
    <tbody className="border-t">
      <tr className="bg-muted/60 font-medium">
        <th scope="rowgroup" className={cn(STICKY, "bg-muted p-0 text-start font-medium")}>
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={pnlCopy.toggleSection(section.name, expanded)}
            onClick={() => setExpanded(!expanded)}
            className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-start focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground", !expanded && "rotate-90")} aria-hidden="true" />
            <span className={cn(isUnassigned && "text-destructive")}>{section.name}</span>
          </button>
          {isUnassigned && <p className="px-3 pb-2 ps-9 text-xs font-normal text-muted-foreground">{pnlCopy.unassignedHint}</p>}
        </th>
        <AmountCells columns={shared.report.columns} cells={section.cells} reportMonth={shared.report.month} />
      </tr>
      {expanded &&
        section.accounts.map((account) => (
          <AccountRows key={account.accountKey} {...shared} account={account} sign={section.kind === "revenue" ? 1 : -1} />
        ))}
    </tbody>
  );
}

function TotalRow({ report, label, cells, strong }: { report: PnlReport; label: string; cells: readonly Cell[]; strong?: boolean }) {
  return (
    <tr className={cn("border-t", strong ? "text-base font-bold" : "font-medium")}>
      <th scope="row" className={cn(STICKY, "bg-background px-3 py-2 text-start")}>
        {label}
      </th>
      {report.columns.map((column, i) => (
        <AmountCells
          key={column.key}
          columns={[column]}
          cells={[cells[i]]}
          reportMonth={report.month}
          className={cn(strong && column.hasData && cells[i].amount < 0 && "text-destructive")}
        />
      ))}
    </tr>
  );
}

/** Sections fold into one row; an account's amount opens the movements behind it. */
export function ReportTable({ companyId, report }: { companyId: string; report: PnlReport }) {
  const [open, setOpen] = useState<OpenCell | null>(null);
  return (
    <div className="overflow-x-auto rounded-lg border" tabIndex={0} role="region" aria-label={pnlCopy.pageTitle}>
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" className={cn(STICKY, "bg-background px-3 py-2 text-start font-medium")}>
              {pnlCopy.lineColumn}
            </th>
            {report.columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                colSpan={2}
                className={cn(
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
          <SectionRows key={section.id} section={section} companyId={companyId} report={report} open={open} onOpen={setOpen} />
        ))}
        <tbody className="border-t-2">
          <TotalRow report={report} label={pnlCopy.totalRevenue} cells={report.totals.revenue} />
          <TotalRow report={report} label={pnlCopy.totalExpenses} cells={report.totals.expenses} />
          <TotalRow report={report} label={pnlCopy.profit} cells={report.totals.profit} strong />
        </tbody>
      </table>
    </div>
  );
}
