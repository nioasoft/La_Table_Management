import type { AccountCell } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatExact, formatShare } from "@/lib/pnl/format";
import { termsText, termText } from "@/lib/pnl/rent-text";

const Amount = ({ value }: { value: number }) => (
  <dd dir="ltr" className="text-end tabular-nums">
    {formatExact(value)}
  </dd>
);

/** How the lease's amount was worked out, beside what the report has. */
export function RentCheck({ cell }: { cell: AccountCell }) {
  const { rent, amount } = cell;
  if (!rent) return null;
  return (
    <dl className="grid w-72 max-w-full grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 rounded-md border bg-background p-3 text-sm">
      {rent.parts.map(({ term, income, amount: partAmount }, i) => (
        <div key={i} className="col-span-2 grid grid-cols-subgrid">
          <dt>
            {termText(term)}
            {income !== null && (
              <span className="block text-xs text-muted-foreground">
                {pnlCopy.rentIncome}: <bdi dir="ltr">{formatExact(income)}</bdi>
              </span>
            )}
          </dt>
          <Amount value={partAmount} />
        </div>
      ))}
      <div className="col-span-2 grid grid-cols-subgrid border-t pt-1.5 font-medium first:border-t-0 first:pt-0">
        <dt>{pnlCopy.rentExpected}</dt>
        <Amount value={rent.expected} />
      </div>
      <dt>
        {pnlCopy.rentBooked}
        {rent.parts.length === 1 && rent.parts[0].income !== null && (
          <span className="text-muted-foreground"> ({formatShare(amount / rent.parts[0].income)})</span>
        )}
      </dt>
      <Amount value={amount} />
      <div className="col-span-2 grid grid-cols-subgrid font-medium">
        <dt>{pnlCopy.rentGap}</dt>
        <Amount value={amount - rent.expected} />
      </div>
    </dl>
  );
}

/** Under the account's name. */
export const RentTermsLine = ({ terms }: { terms: Parameters<typeof termsText>[0] }) => (
  <span className="block text-xs text-muted-foreground">{pnlCopy.rentTerms(termsText(terms))}</span>
);
