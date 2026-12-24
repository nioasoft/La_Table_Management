"use client";

import { Check, X } from "lucide-react";
import { toast } from "sonner";

import type { AccountCell, PnlReport } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatShare, formatTarget } from "@/lib/pnl/format";
import { monthLabel } from "@/lib/pnl/months";
import { cn } from "@/lib/utils";
import { useSavePnlCell } from "@/queries/pnl";

import { ABOVE_TARGET_STYLE, MARK_STYLE } from "./cell-mark";

const CHIP = "cursor-pointer px-2 py-1 text-sm hover:opacity-80 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";

interface ReviewBarProps {
  companyId: string;
  canEdit: boolean;
  /** A view-only user reads the same list, in words that ask nothing of them. */
  isViewer: boolean;
  report: PnlReport;
  /** null = the section itself, not one of its accounts. */
  onPick: (sectionId: string, accountKey: string | null) => void;
  /** She gave her verdict on the account: whatever was opened to look at it can close. */
  onDone: (accountKey: string) => void;
}

interface Item {
  sectionId: string;
  accountKey: string;
  name: string;
  cell: AccountCell;
  mark: "missing" | "jump" | "problem";
}

interface ItemChipProps {
  item: Item;
  canEdit: boolean;
  saving: boolean;
  onPick: () => void;
  onVerdict: (verdict: "ok" | "problem") => void;
}

/** One flag: its name opens the account, and beside it OK / not OK without leaving the list. */
function ItemChip({ item, canEdit, saving, onPick, onVerdict }: ItemChipProps) {
  const { name, mark } = item;
  return (
    <li className={cn("flex items-stretch overflow-hidden rounded-md", MARK_STYLE[mark])}>
      <button type="button" onClick={onPick} className={CHIP}>
        <bdi>{name}</bdi> <span className="font-medium">{pnlCopy.marks[mark]}</span>
      </button>
      {canEdit && (
        <>
          <button
            type="button"
            disabled={saving}
            aria-label={pnlCopy.markOkOf(name)}
            onClick={() => onVerdict("ok")}
            className={cn(CHIP, "flex items-center gap-1 border-s border-current/25")}
          >
            <Check className="size-3.5" aria-hidden="true" />
            {pnlCopy.markOk}
          </button>
          {mark !== "problem" && (
            <button
              type="button"
              disabled={saving}
              aria-label={pnlCopy.markProblemOf(name)}
              onClick={() => onVerdict("problem")}
              className={cn(CHIP, "flex items-center gap-1 border-s border-current/25")}
            >
              <X className="size-3.5" aria-hidden="true" />
              {pnlCopy.markProblem}
            </button>
          )}
        </>
      )}
    </li>
  );
}

/** The report month's open flags in one place, also those inside folded sections. */
export function ReviewBar({ companyId, canEdit, isViewer, report, onPick, onDone }: ReviewBarProps) {
  const save = useSavePnlCell(companyId);
  const column = report.columns.findIndex((c) => c.key === report.month);
  const items = report.sections.flatMap((section) =>
    section.accounts.flatMap(({ accountKey, name, cells }): Item[] => {
      const cell = cells[column];
      const { mark } = cell;
      return mark === "missing" || mark === "jump" || mark === "problem" ? [{ sectionId: section.id, accountKey, name, cell, mark }] : [];
    })
  );
  const above = report.sections.filter((s) => s.overTarget[column]);
  const open = items.filter((i) => i.mark !== "problem");
  const problems = items.filter((i) => i.mark === "problem");
  const month = monthLabel(report.month);

  const chip = (item: Item) => (
    <ItemChip
      key={item.accountKey}
      item={item}
      canEdit={canEdit}
      saving={save.isPending}
      onPick={() => onPick(item.sectionId, item.accountKey)}
      onVerdict={(verdict) =>
        save.mutate(
          {
            accountKey: item.accountKey,
            month: report.month,
            manualAmount: null,
            checked: verdict === "ok",
            problem: verdict === "problem",
            note: item.cell.note,
          },
          {
            onSuccess: () => {
              toast.success(pnlCopy.saved);
              onDone(item.accountKey);
            },
            onError: (err) => toast.error(err.message),
          }
        )
      }
    />
  );

  return (
    <div className="space-y-3">
      {above.length + open.length === 0 ? (
        <p className="text-sm text-muted-foreground">{(isViewer ? pnlCopy.viewerNothingToReview : pnlCopy.nothingToReview)(month)}</p>
      ) : (
        <div className="space-y-2">
          <h2 className="text-sm font-medium">{(isViewer ? pnlCopy.viewerReview : pnlCopy.review)(month, above.length + open.length)}</h2>
          <ul className="flex flex-wrap gap-2">
            {above.map((section) => (
              <li key={section.id}>
                <button type="button" onClick={() => onPick(section.id, null)} className={cn(CHIP, "rounded-md font-medium", ABOVE_TARGET_STYLE)}>
                  {pnlCopy.aboveTarget(section.name, formatShare(section.cells[column].share), pnlCopy.target(formatTarget(section.target ?? 0)))}
                </button>
              </li>
            ))}
            {open.map(chip)}
          </ul>
        </div>
      )}
      {problems.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-medium">{pnlCopy.problems(problems.length)}</h2>
          <ul className="flex flex-wrap gap-2">{problems.map(chip)}</ul>
        </div>
      )}
    </div>
  );
}
