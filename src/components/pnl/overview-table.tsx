import Link from "next/link";

import { shortCompanyName } from "@/lib/debt-aging/copy";
import type { Cell } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatAmount, formatShare, formatTarget } from "@/lib/pnl/format";
import type { OverviewCell, PnlOverview } from "@/lib/pnl/overview";
import { cn } from "@/lib/utils";

import { LINE, STICKY } from "./amount-cells";
import { ABOVE_TARGET_STYLE } from "./cell-mark";

interface RowProps {
  label: string;
  companies: PnlOverview["companies"];
  cells: ReadonlyArray<Cell | OverviewCell | null>;
  /** The income has no share worth reading: it is the 100%. */
  amountOnly?: boolean;
  strong?: boolean;
  alert?: boolean;
}

function CompareRow({ label, companies, cells, amountOnly, strong, alert }: RowProps) {
  return (
    <tr className={cn(strong && "font-bold")}>
      <th scope="row" className={cn(LINE, STICKY, "bg-background px-3 py-2 text-start font-medium", strong && "font-bold", alert && "text-destructive")}>
        {label}
      </th>
      {companies.map((company, i) => {
        const cell = cells[i];
        const over = cell !== null && "overTarget" in cell && cell.overTarget;
        const target = cell !== null && "target" in cell ? cell.target : null;
        const main = cell && (amountOnly ? formatAmount(cell.amount) : formatShare(cell.share) || formatAmount(cell.amount));
        return (
          <td key={company.id} className={cn(LINE, "whitespace-nowrap border-s px-2 py-2 text-start align-top tabular-nums")}>
            {cell && (
              <>
                <span
                  dir="ltr"
                  title={target === null ? undefined : pnlCopy.target(formatTarget(target))}
                  className={cn(over && cn("-mx-1 rounded px-1 font-semibold", ABOVE_TARGET_STYLE), strong && cell.amount < 0 && "text-destructive")}
                >
                  {main}
                </span>
                {over && target !== null && <span className="sr-only"> {pnlCopy.target(formatTarget(target))}</span>}
                {!amountOnly && cell.share !== null && (
                  <span dir="ltr" className="block w-fit text-xs font-normal text-muted-foreground">
                    {formatAmount(cell.amount)}
                  </span>
                )}
              </>
            )}
          </td>
        );
      })}
    </tr>
  );
}

/** A restaurant per column, a section per row: the share of its own income first, so big and small ones compare. */
export function OverviewTable({ overview }: { overview: PnlOverview }) {
  const { companies, sections, totals, month } = overview;
  return (
    // relative: keeps the screen-reader texts inside, or they widen the whole page on a phone.
    <div className="relative w-fit max-w-full overflow-x-auto rounded-lg border" tabIndex={0} role="region" aria-label={pnlCopy.overviewTitle}>
      <table className="border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th scope="col" className={cn(LINE, STICKY, "bg-background px-3 py-2 text-start text-xs font-medium text-muted-foreground")}>
              {pnlCopy.sectionColumn}
            </th>
            {companies.map((c) => (
              <th key={c.id} scope="col" className={cn(LINE, "min-w-24 border-s px-2 py-2 text-start align-top font-medium")}>
                <Link
                  href={`/admin/pnl?${new URLSearchParams({ company: c.id, month }).toString()}`}
                  className="rounded underline decoration-muted-foreground/40 decoration-dotted underline-offset-4 hover:decoration-solid focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {shortCompanyName(c.name)}
                </Link>
                {!c.hasData && <span className="block text-xs font-normal text-muted-foreground">{pnlCopy.overviewNoData}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <CompareRow label={pnlCopy.totalRevenue} companies={companies} cells={totals.revenue} amountOnly />
          {sections.map((s) => (
            <CompareRow key={s.id} label={s.name} companies={companies} cells={s.cells} alert={s.kind === "unassigned"} />
          ))}
          <CompareRow label={pnlCopy.totalExpenses} companies={companies} cells={totals.expenses} />
          <CompareRow label={pnlCopy.profit} companies={companies} cells={totals.profit} strong />
        </tbody>
      </table>
    </div>
  );
}
