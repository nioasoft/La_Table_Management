"use client";

import type { PnlReport } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import { monthLabel } from "@/lib/pnl/months";
import { cn } from "@/lib/utils";

import { MARK_STYLE } from "./cell-mark";

interface ReviewBarProps {
  report: PnlReport;
  onPick: (sectionId: string, accountKey: string) => void;
}

/** The report month's open flags in one place, also those inside folded sections. */
export function ReviewBar({ report, onPick }: ReviewBarProps) {
  const column = report.columns.findIndex((c) => c.key === report.month);
  const items = report.sections.flatMap((section) =>
    section.accounts.flatMap((account) => {
      const { mark } = account.cells[column];
      return mark === "missing" || mark === "jump" ? [{ sectionId: section.id, account, mark }] : [];
    })
  );
  const month = monthLabel(report.month);
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{pnlCopy.nothingToReview(month)}</p>;
  return (
    <div className="space-y-2">
      <h2 className="text-sm font-medium">{pnlCopy.review(month, items.length)}</h2>
      <ul className="flex flex-wrap gap-2">
        {items.map(({ sectionId, account, mark }) => (
          <li key={account.accountKey}>
            <button
              type="button"
              onClick={() => onPick(sectionId, account.accountKey)}
              className={cn(
                "cursor-pointer rounded-md px-2 py-1 text-sm hover:opacity-80 focus-visible:outline-2 focus-visible:outline-ring",
                MARK_STYLE[mark]
              )}
            >
              <bdi>{account.name}</bdi> <span className="font-medium">{pnlCopy.marks[mark]}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
