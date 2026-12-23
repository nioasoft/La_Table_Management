"use client";

import { X } from "lucide-react";
import { useId } from "react";

import { ErrorNotice } from "@/components/hashavshevet/preview-notices";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatIsraeliDate } from "@/lib/debt-aging/copy";
import { columnLabel } from "@/lib/pnl/columns";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatExact } from "@/lib/pnl/format";
import type { ColumnSpec } from "@/lib/pnl/months";
import { usePnlMovements } from "@/queries/pnl";

/** The report row whose movements are shown. */
export interface MovementsRow {
  target: { accountKey: string } | { sectionId: string };
  name: string;
  /** Costs are stored negative and shown positive, like the cell that opened this panel. */
  sign: 1 | -1;
  /** For a section: which account each movement belongs to. */
  accountNames?: ReadonlyMap<string, string>;
}

interface MovementsPanelProps {
  companyId: string;
  row: MovementsRow;
  column: ColumnSpec & { hasData: boolean };
  /** For a view-only user: the approved month whose copy is read. */
  approvedMonth?: string;
  onClose: () => void;
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <Button variant="outline" size="sm" onClick={onClose}>
      <X aria-hidden="true" />
      {pnlCopy.closeMovements}
    </Button>
  );
}

/** Runs when the list appears. A row low on the screen opens it below the fold, where its last lines and total are not seen. */
const bringIntoView = (list: HTMLDivElement | null) => list?.scrollIntoView({ block: "nearest", inline: "nearest" });

/** The ledger movements behind one cell. They add up to the number in it. */
export function MovementsPanel({ companyId, row, column, approvedMonth, onClose }: MovementsPanelProps) {
  const { target, name, sign, accountNames } = row;
  const titleId = useId();
  const range = { from: column.months[0], to: column.months[column.months.length - 1] };
  const { data, isPending, isError, refetch } = usePnlMovements(companyId, { ...target, ...range }, approvedMonth);
  const title = pnlCopy.movementsTitle(name, columnLabel(column));

  if (isPending) {
    return (
      <div role="status" className="space-y-2">
        <span className="text-sm text-muted-foreground">{pnlCopy.movementsLoading}</span>
        <Skeleton className="h-16 w-full max-w-2xl" />
      </div>
    );
  }
  if (isError) return <ErrorNotice message={pnlCopy.movementsFailed} onRefresh={() => refetch()} actionLabel={pnlCopy.retry} />;
  if (data.length === 0) {
    return (
      <div className="flex items-center gap-4">
        <p className="text-sm text-muted-foreground">{pnlCopy.movementsEmpty}</p>
        <CloseButton onClose={onClose} />
      </div>
    );
  }

  const columns = pnlCopy.movementColumns;
  const hasCounter = data.some((m) => m.counterAccount !== null);
  const total = data.reduce((cents, m) => cents + Math.round(m.amount * 100), 0) / 100;
  return (
    // Never taller than the screen. Only the rows scroll: the way to close it and the total stay in sight.
    <div ref={bringIntoView} className="flex max-h-[calc(100dvh-4rem)] max-w-3xl scroll-my-4 flex-col rounded-md border bg-background">
      <div className="flex shrink-0 items-center justify-between gap-4 border-b px-3 py-2 text-sm font-medium">
        <span id={titleId}>{title}</span>
        <CloseButton onClose={onClose} />
      </div>
      <div className="min-h-0 overflow-auto rounded-b-md">
        <table aria-labelledby={titleId} className="w-full text-sm">
          <thead className="sticky top-0 bg-background [&_th]:shadow-[inset_0_-1px_0_var(--color-border)]">
            <tr className="text-xs text-muted-foreground">
              <th scope="col" className="px-3 py-1.5 text-start font-medium">{columns.valueDate}</th>
              {accountNames && <th scope="col" className="px-3 py-1.5 text-start font-medium">{columns.account}</th>}
              <th scope="col" className="px-3 py-1.5 text-start font-medium">{columns.reference}</th>
              <th scope="col" className="px-3 py-1.5 text-start font-medium">{columns.details}</th>
              {hasCounter && <th scope="col" className="px-3 py-1.5 text-start font-medium">{columns.counterAccount}</th>}
              <th scope="col" className="px-3 py-1.5 text-start font-medium">{columns.amount}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((m) => (
              <tr key={m.id} className="border-t">
                <td className="whitespace-nowrap px-3 py-1.5 tabular-nums">
                  {formatIsraeliDate(m.valueDate)}
                  {m.docDate !== m.valueDate && (
                    <span className="ms-2 text-xs text-muted-foreground">
                      {columns.docDate} {formatIsraeliDate(m.docDate)}
                    </span>
                  )}
                </td>
                {accountNames && <td className="px-3 py-1.5"><bdi>{accountNames.get(m.accountKey) ?? m.accountKey}</bdi></td>}
                <td className="px-3 py-1.5 tabular-nums">
                  <bdi>{[m.reference1, m.reference2].filter(Boolean).join(" / ")}</bdi>
                </td>
                <td className="px-3 py-1.5"><bdi>{m.details}</bdi></td>
                {hasCounter && <td className="px-3 py-1.5"><bdi>{m.counterAccount}</bdi></td>}
                <td className="px-3 py-1.5 text-start tabular-nums"><span dir="ltr">{formatExact(sign * m.amount)}</span></td>
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 bg-background [&_td]:shadow-[inset_0_1px_0_var(--color-border)]">
            <tr className="font-medium">
              <td colSpan={3 + (accountNames ? 1 : 0) + (hasCounter ? 1 : 0)} className="px-3 py-1.5">
                <span className="flex items-center justify-between gap-4">
                  {pnlCopy.movementsTotal}
                  {/* The one at the top leaves the screen when the page itself is scrolled down. */}
                  <CloseButton onClose={onClose} />
                </span>
              </td>
              <td className="px-3 py-1.5 text-start tabular-nums"><span dir="ltr">{formatExact(sign * total)}</span></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
