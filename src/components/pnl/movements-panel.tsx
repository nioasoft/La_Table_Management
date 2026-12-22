"use client";

import { ErrorNotice } from "@/components/hashavshevet/preview-notices";
import { Skeleton } from "@/components/ui/skeleton";
import { formatIsraeliDate } from "@/lib/debt-aging/copy";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatExact } from "@/lib/pnl/format";
import { monthLabel } from "@/lib/pnl/months";
import { usePnlMovements } from "@/queries/pnl";

interface MovementsPanelProps {
  companyId: string;
  accountKey: string;
  accountName: string;
  month: string;
  /** Costs are stored negative and shown positive, like the cell that opened this panel. */
  sign: 1 | -1;
}

/** The ledger movements behind one cell. They add up to the number in it. */
export function MovementsPanel({ companyId, accountKey, accountName, month, sign }: MovementsPanelProps) {
  const { data, isPending, isError, refetch } = usePnlMovements(companyId, accountKey, month);
  const title = pnlCopy.movementsTitle(accountName, monthLabel(month));

  if (isPending) {
    return (
      <div role="status" className="space-y-2">
        <span className="text-sm text-muted-foreground">{pnlCopy.movementsLoading}</span>
        <Skeleton className="h-16 w-full max-w-2xl" />
      </div>
    );
  }
  if (isError) return <ErrorNotice message={pnlCopy.movementsFailed} onRefresh={() => refetch()} actionLabel={pnlCopy.retry} />;
  if (data.length === 0) return <p className="text-sm text-muted-foreground">{pnlCopy.movementsEmpty}</p>;

  const columns = pnlCopy.movementColumns;
  const total = data.reduce((cents, m) => cents + Math.round(m.amount * 100), 0) / 100;
  return (
    <div className="max-h-96 max-w-3xl overflow-auto overscroll-contain rounded-md border bg-background">
      <table className="w-full text-sm">
        <caption className="border-b px-3 py-2 text-start font-medium">{title}</caption>
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" className="px-3 py-1.5 text-start font-medium">{columns.valueDate}</th>
            <th scope="col" className="px-3 py-1.5 text-start font-medium">{columns.reference}</th>
            <th scope="col" className="px-3 py-1.5 text-start font-medium">{columns.details}</th>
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
              <td className="px-3 py-1.5 tabular-nums">
                <bdi>{[m.reference1, m.reference2].filter(Boolean).join(" / ")}</bdi>
              </td>
              <td className="px-3 py-1.5"><bdi>{m.details}</bdi></td>
              <td className="px-3 py-1.5 text-start tabular-nums"><span dir="ltr">{formatExact(sign * m.amount)}</span></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t font-medium">
            <td colSpan={3} className="px-3 py-1.5">{pnlCopy.movementsTotal}</td>
            <td className="px-3 py-1.5 text-start tabular-nums"><span dir="ltr">{formatExact(sign * total)}</span></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
