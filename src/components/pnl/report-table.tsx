"use client";

import { ChevronsDownUp } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { Cell, PnlReport, ReportSection } from "@/lib/pnl/build-report";
import { columnLabel } from "@/lib/pnl/columns";
import { pnlCopy } from "@/lib/pnl/copy";
import { cn } from "@/lib/utils";

import { AccountSearch } from "./account-search";
import { AmountCells, LINE, MONTH_END, MONTH_START, STICKY, type OpenCell } from "./amount-cells";
import { legendMarks, MarkLegend } from "./cell-mark";
import { ReviewBar } from "./review-bar";
import { accountRowId, groupRowId, SectionRows } from "./section-rows";

/** The bottom line of the report month: the number everyone opens the report for. */
const MONTH_RESULT = "border-b-2 border-b-foreground/70 text-lg";
const MONTH_PROFIT = cn(MONTH_RESULT, "text-emerald-700 dark:text-emerald-400");
const MONTH_LOSS = cn(MONTH_RESULT, "text-destructive");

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
        monthClassName={strong ? (cell) => (cell.amount < 0 ? MONTH_LOSS : MONTH_PROFIT) : undefined}
      />
    </tr>
  );
}

function HeaderRow({ report }: { report: PnlReport }) {
  return (
    <tr className="text-xs text-muted-foreground">
      <th scope="col" className={cn(LINE, STICKY, "bg-background px-3 py-2 text-start font-medium")}>
        {pnlCopy.lineColumn}
      </th>
      {report.columns.map((column) => (
        <Fragment key={column.key}>
          <th
            data-month={column.key}
            scope="col"
            colSpan={2}
            className={cn(
              LINE,
              "whitespace-nowrap border-s px-3 py-2 text-start font-medium",
              column.key === report.month && cn(MONTH_START, MONTH_END, "border-t-2 border-t-foreground/70 text-sm font-bold text-foreground")
            )}
          >
            {columnLabel(column)}
            {column.kind === "prevYear" && <span className="ms-1">({pnlCopy.lastYearTag})</span>}
          </th>
          {column.kind === "prevYear" && (
            <th scope="col" className={cn(LINE, "whitespace-nowrap border-s px-3 py-2 text-start font-medium")}>
              {pnlCopy.yearChange}
            </th>
          )}
        </Fragment>
      ))}
    </tr>
  );
}

/** What is unfolded and which amount is open. Rows are named by section id, or by `groupRowId` for a department. */
function useFolding(report: PnlReport) {
  const [open, setOpen] = useState<OpenCell | null>(null);
  /** Only the rows she opened or folded herself; the rest follow their default. */
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  /** Rows a flag's chip unfolded to show its account; they fold back once she dealt with it. */
  const [unfoldedFor, setUnfoldedFor] = useState<readonly string[]>([]);

  const isExpanded = (section: ReportSection) => toggled.get(section.id) ?? section.defaultOpen;
  const isGroupExpanded = (sectionId: string, groupId: string) => toggled.get(groupRowId(sectionId, groupId)) ?? false;
  const setAll = (ids: readonly string[], on: boolean) => setToggled((prev) => new Map([...prev, ...ids.map((id) => [id, on] as const)]));

  return {
    open,
    setOpen,
    isExpanded,
    isGroupExpanded,
    toggle: (id: string, on: boolean) => {
      setUnfoldedFor((ids) => ids.filter((x) => x !== id));
      setAll([id], on);
    },
    isAllClosed: open === null && !report.sections.some(isExpanded),
    closeAll: () => {
      setOpen(null);
      setUnfoldedFor([]);
      setToggled(new Map(report.sections.map((s) => [s.id, false])));
    },
    pick: (sectionId: string, accountKey: string | null) => {
      const section = report.sections.find((s) => s.id === sectionId);
      const groupId = section?.accounts.find((a) => a.accountKey === accountKey)?.groupId ?? null;
      const folded = [
        ...(section && !isExpanded(section) ? [sectionId] : []),
        ...(groupId !== null && !isGroupExpanded(sectionId, groupId) ? [groupRowId(sectionId, groupId)] : []),
      ];
      setAll(folded, true);
      // Looking at a section is not something to finish, so nothing folds it back.
      if (accountKey !== null) setUnfoldedFor((ids) => [...ids, ...folded]);
      setOpen(accountKey === null ? null : { rowId: accountRowId(accountKey), columnKey: report.month });
    },
    done: (accountKey: string) => {
      if (open?.rowId !== accountRowId(accountKey)) return;
      setOpen(null);
      setAll(unfoldedFor, false);
      setUnfoldedFor([]);
    },
  };
}

/** On a viewer's upright phone the numbers come first and fill the screen; the explanations go under them. */
const PHONE_LAST = "max-sm:portrait:pointer-coarse:order-last";
const PHONE_FULL = "max-sm:portrait:pointer-coarse:w-full";

interface ReportTableProps {
  companyId: string;
  report: PnlReport;
  canEdit: boolean;
  /** Sections ticked as checked in outside software. */
  outsideChecks: readonly string[];
  /** Set for a view-only user: the approved month they are reading. */
  approvedMonth?: string;
}

/** Sections fold into one row; any amount opens the movements behind it. */
export function ReportTable({ companyId, report, canEdit, outsideChecks, approvedMonth }: ReportTableProps) {
  const { open, setOpen, isExpanded, isGroupExpanded, toggle, isAllClosed, closeAll, pick, done } = useFolding(report);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // On a phone the table opens on its oldest month; a viewer came for the approved one. Again when they choose other columns.
    if (!approvedMonth) return;
    // A phone on its side is so low that the table would start under the screen.
    const block = window.matchMedia("(max-height: 500px)").matches ? "start" : "nearest";
    scroller.current?.querySelector(`[data-month="${approvedMonth}"]`)?.scrollIntoView({ inline: "nearest", block });
  }, [approvedMonth, report.columns.length]);
  /** The account a search just opened. A new object each time, so finding the same one again scrolls again. */
  const [found, setFound] = useState<{ accountKey: string } | null>(null);
  useEffect(() => {
    if (!found) return;
    const rows = scroller.current?.querySelectorAll<HTMLElement>("[data-account]") ?? [];
    [...rows].find((row) => row.dataset.account === found.accountKey)?.scrollIntoView({ block: "center", inline: "nearest" });
  }, [found]);
  return (
    <div className="flex flex-col gap-3">
      {!approvedMonth && (
        <AccountSearch
          report={report}
          onPick={({ sectionId, accountKey }) => {
            pick(sectionId, accountKey);
            setFound({ accountKey });
          }}
        />
      )}
      <ReviewBar companyId={companyId} canEdit={canEdit} isViewer={approvedMonth !== undefined} report={report} onPick={pick} onDone={done} />
      <div className={cn(approvedMonth && PHONE_LAST)}>
        <MarkLegend marks={legendMarks(report, approvedMonth !== undefined)} />
      </div>
      <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2", approvedMonth && PHONE_LAST)}>
        <Button type="button" size="sm" variant="outline" disabled={isAllClosed} onClick={closeAll}>
          <ChevronsDownUp aria-hidden="true" />
          {pnlCopy.closeAll}
        </Button>
        <p className="text-sm text-muted-foreground">{approvedMonth ? pnlCopy.viewerHint : pnlCopy.movementsHint}</p>
      </div>
      {/* relative: keeps the screen-reader texts inside, or they widen the whole page on a phone. */}
      <div ref={scroller} className={cn("relative w-fit max-w-full overflow-x-auto rounded-lg border", approvedMonth && PHONE_FULL)} tabIndex={0} role="region" aria-label={pnlCopy.pageTitle}>
        <table className={cn("border-separate border-spacing-0 text-sm", approvedMonth && PHONE_FULL)}>
          <thead>
            <HeaderRow report={report} />
          </thead>
          {report.sections.map((section) => (
            <SectionRows
              key={section.id}
              section={section}
              isCheckedOutside={outsideChecks.includes(section.id)}
              expanded={isExpanded(section)}
              onToggle={() => toggle(section.id, !isExpanded(section))}
              isGroupExpanded={(groupId) => isGroupExpanded(section.id, groupId)}
              onToggleGroup={(groupId) => toggle(groupRowId(section.id, groupId), !isGroupExpanded(section.id, groupId))}
              companyId={companyId}
              canEdit={canEdit}
              report={report}
              approvedMonth={approvedMonth}
              open={open}
              onOpen={setOpen}
              onDone={done}
            />
          ))}
          <tbody>
            <TotalRow report={report} label={pnlCopy.totalExpenses} cells={report.totals.expenses} />
            <TotalRow report={report} label={pnlCopy.profit} cells={report.totals.profit} strong />
          </tbody>
        </table>
      </div>
    </div>
  );
}
