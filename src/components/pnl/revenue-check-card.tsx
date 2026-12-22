import { cn } from "@/lib/utils";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatAmount } from "@/lib/pnl/format";
import { monthLabel } from "@/lib/pnl/months";
import type { RevenueCheck } from "@/lib/pnl/revenue-check";

import { ABOVE_TARGET_STYLE } from "./cell-mark";

interface RevenueCheckCardProps {
  month: string;
  check: RevenueCheck | null;
}

const Amount = ({ value }: { value: number }) => (
  <dd dir="ltr" className="text-end tabular-nums">
    {Math.round(value) === 0 ? "0" : formatAmount(value)}
  </dd>
);

/** One line: does the income match Tabit. Opened, how it was worked out. */
export function RevenueCheckCard({ month, check }: RevenueCheckCardProps) {
  if (!check) return <p className="text-sm text-muted-foreground">{pnlCopy.revenueNoTurnover(monthLabel(month))}</p>;
  const { ledger, turnover, restaurants, differences, gap, isOff } = check;
  const amount = formatAmount(Math.abs(gap));
  return (
    <details className="w-fit max-w-full rounded-md border text-sm">
      <summary className={cn("cursor-pointer rounded-md px-3 py-2 font-medium", isOff && ABOVE_TARGET_STYLE)}>
        {isOff ? pnlCopy.revenueOff(amount, gap > 0) : pnlCopy.revenueMatches}
      </summary>
      <dl className="grid grid-cols-[1fr_auto] gap-x-8 gap-y-1.5 p-3">
        <dt>{pnlCopy.revenueTurnover}</dt>
        <Amount value={turnover} />
        {restaurants.length > 1 &&
          restaurants.map((r) => (
            <div key={r.name} className="col-span-2 grid grid-cols-subgrid text-muted-foreground">
              <dt className="ps-4">{r.name}</dt>
              <Amount value={r.turnover} />
            </div>
          ))}
        {differences.map((d) => (
          <div key={d.name} className="col-span-2 grid grid-cols-subgrid">
            <dt>
              {pnlCopy.revenueDifference(d.name)}
              {d.missing && <span className="text-muted-foreground"> {pnlCopy.revenueMissing[d.missing]}</span>}
            </dt>
            <Amount value={d.amount} />
          </div>
        ))}
        <div className="col-span-2 grid grid-cols-subgrid border-t pt-1.5">
          <dt>{pnlCopy.revenueExpected}</dt>
          <Amount value={ledger - gap} />
        </div>
        <dt>{pnlCopy.revenueLedger}</dt>
        <Amount value={ledger} />
        <div className="col-span-2 grid grid-cols-subgrid font-medium">
          <dt>{pnlCopy.revenueGap}</dt>
          <Amount value={gap} />
        </div>
      </dl>
      <p className="px-3 pb-3 text-xs text-muted-foreground">{pnlCopy.revenueHint}</p>
    </details>
  );
}
