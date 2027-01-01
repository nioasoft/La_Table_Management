import { ChevronDown } from "lucide-react";
import { Fragment } from "react";

import type { PnlReport, ReportAccount, ReportGroup, ReportSection } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatExact } from "@/lib/pnl/format";
import { formatTarget } from "@/lib/pnl/format";
import { cn } from "@/lib/utils";
import { OUTSIDE_CHECK_SECTIONS } from "@/schemas/pnl";

import { AmountCells, LINE, STICKY, tableWidth, type OpenCell } from "./amount-cells";
import { CellEditor } from "./cell-editor";
import { MovementsPanel, type MovementsRow } from "./movements-panel";
import { OutsideCheck } from "./outside-check";
import { RentCheck, RentTermsLine } from "./rent-check";

export const accountRowId = (accountKey: string): string => `account:${accountKey}`;
export const groupRowId = (sectionId: string, groupId: string): string => `group:${sectionId}:${groupId}`;

interface SharedProps {
  companyId: string;
  canEdit: boolean;
  report: PnlReport;
  /** Set for a view-only user: the approved month they are reading. */
  approvedMonth?: string;
  open: OpenCell | null;
  onOpen: (cell: OpenCell | null) => void;
  /** An account was saved: what was opened for it closes. */
  onDone: (accountKey: string) => void;
}

/** The movements behind the open amount, right under its row. */
function MovementsRowOf({
  companyId,
  canEdit,
  report,
  approvedMonth,
  open,
  onOpen,
  onDone,
  rowId,
  row,
  account,
}: SharedProps & { rowId: string; row: MovementsRow; account?: ReportAccount }) {
  const index = open?.rowId === rowId ? report.columns.findIndex((c) => c.key === open.columnKey) : -1;
  if (index === -1) return null;
  const column = report.columns[index];
  const cell = account?.cells[index];
  return (
    <tr>
      <td colSpan={tableWidth(report.columns)} className={cn(LINE, "bg-muted/40 p-0")}>
        <div className="sticky start-0 flex w-fit max-w-[calc(100vw-4rem)] flex-wrap items-start gap-3 p-3 sm:ps-9">
          {/* The movements do not add up to a manual amount: say so, and why. */}
          {approvedMonth && cell?.mark === "manual" && <p className="basis-full text-sm">{pnlCopy.viewerManual(formatExact(cell.amount), cell.note)}</p>}
          {approvedMonth && cell?.mark === "calculated" && <p className="basis-full text-sm">{pnlCopy.viewerCalculated(formatExact(cell.amount))}</p>}
          <MovementsPanel companyId={companyId} row={row} column={column} approvedMonth={approvedMonth} onClose={() => onOpen(null)} />
          {cell && <RentCheck cell={cell} />}
          {canEdit && account && column.kind === "month" && (
            <CellEditor
              // A save reloads the report: the form restarts from what was saved.
              key={`${column.key} ${account.cells[index].mark} ${account.cells[index].amount} ${account.cells[index].note}`}
              companyId={companyId}
              accountKey={account.accountKey}
              month={column.months[0]}
              cell={account.cells[index]}
              sign={row.sign}
              onDone={() => onDone(account.accountKey)}
            />
          )}
        </div>
      </td>
    </tr>
  );
}

function AccountRows({ account, sign, ...shared }: SharedProps & { account: ReportAccount; sign: 1 | -1 }) {
  const rowId = accountRowId(account.accountKey);
  const { report, open, onOpen } = shared;
  const isOpen = open?.rowId === rowId;
  return (
    <>
      <tr data-account={account.accountKey} className="hover:bg-muted/40">
        <th scope="row" className={cn(LINE, STICKY, "bg-background py-1.5 pe-2 text-start font-normal", account.groupId === null ? "ps-9" : "ps-14")}>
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
          {account.rentTerms && <RentTermsLine terms={account.rentTerms} />}
        </th>
        <AmountCells columns={report.columns} cells={account.cells} reportMonth={report.month} drill={{ rowId, name: account.name, open, onOpen }} />
      </tr>
      <MovementsRowOf {...shared} rowId={rowId} account={account} row={{ target: { accountKey: account.accountKey }, name: account.name, sign }} />
    </>
  );
}

/** A department's one line. Opened, its accounts follow. */
function GroupRow({ group, report, expanded, onToggle }: { group: ReportGroup; report: PnlReport; expanded: boolean; onToggle: () => void }) {
  return (
    <tr className="hover:bg-muted/40">
      <th scope="row" className={cn(LINE, STICKY, "bg-background p-0 text-start font-normal")}>
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={pnlCopy.toggleSection(group.name, expanded)}
          onClick={onToggle}
          className="flex w-full cursor-pointer items-center gap-2 py-1.5 pe-2 ps-9 text-start hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground", !expanded && "rotate-90")} aria-hidden="true" />
          {group.name}
        </button>
      </th>
      <AmountCells columns={report.columns} cells={group.cells} reportMonth={report.month} />
    </tr>
  );
}

interface SectionRowsProps extends SharedProps {
  section: ReportSection;
  /** For the sections also checked in outside software: ticked for this month. */
  isCheckedOutside: boolean;
  expanded: boolean;
  onToggle: () => void;
  isGroupExpanded: (groupId: string) => boolean;
  onToggleGroup: (groupId: string) => void;
}

function SectionRow({ section, isCheckedOutside, expanded, onToggle, ...shared }: Omit<SectionRowsProps, "isGroupExpanded" | "onToggleGroup">) {
  const { companyId, canEdit, report, open, onOpen } = shared;
  const isUnassigned = section.kind === "unassigned";
  const checkedElsewhere = canEdit ? OUTSIDE_CHECK_SECTIONS.find((id) => id === section.id) : undefined;
  return (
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
        {checkedElsewhere && <OutsideCheck companyId={companyId} sectionId={checkedElsewhere} month={report.month} checked={isCheckedOutside} />}
        {isUnassigned && canEdit && <p className="px-3 pb-2 ps-9 text-xs font-normal text-muted-foreground">{pnlCopy.unassignedHint}</p>}
      </th>
      <AmountCells
        columns={report.columns}
        cells={section.cells}
        reportMonth={report.month}
        className="bg-muted"
        overTarget={section.overTarget}
        drill={{ rowId: `section:${section.id}`, name: section.name, open, onOpen }}
      />
    </tr>
  );
}

export function SectionRows({ isGroupExpanded, onToggleGroup, ...props }: SectionRowsProps) {
  const { section, isCheckedOutside: _checked, expanded, onToggle: _toggle, ...shared } = props;
  const { report } = shared;
  const sign = section.kind === "revenue" ? 1 : -1;
  const accountNames = new Map(section.accounts.map((a) => [a.accountKey, a.name]));
  const groupStartingAt = (i: number) =>
    section.accounts[i].groupId === section.accounts[i - 1]?.groupId ? undefined : section.groups.find((g) => g.id === section.accounts[i].groupId);
  return (
    <tbody>
      <SectionRow {...props} />
      <MovementsRowOf {...shared} rowId={`section:${section.id}`} row={{ target: { sectionId: section.id }, name: section.name, sign, accountNames }} />
      {expanded &&
        section.accounts.map((account, i) => {
          const group = groupStartingAt(i);
          return (
            <Fragment key={account.accountKey}>
              {group && <GroupRow group={group} report={report} expanded={isGroupExpanded(group.id)} onToggle={() => onToggleGroup(group.id)} />}
              {(account.groupId === null || isGroupExpanded(account.groupId)) && <AccountRows {...shared} account={account} sign={sign} />}
              {section.subtotal?.count === i + 1 && (
                <tr className="font-bold">
                  <th scope="row" className={cn(LINE, STICKY, "border-y-2 bg-muted py-2 pe-2 ps-9 text-start font-bold")}>
                    {pnlCopy.totalPurchases}
                  </th>
                  <AmountCells columns={report.columns} cells={section.subtotal.cells} reportMonth={report.month} className="border-y-2 bg-muted" />
                </tr>
              )}
            </Fragment>
          );
        })}
    </tbody>
  );
}
