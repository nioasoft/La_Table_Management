import { pnlCopy } from "./copy";
import { formatRate, formatMoney } from "./format";
import type { RentTerm } from "./rent";

/** A lease's terms in words, as Reut would write them beside the row. */
export function termText(term: RentTerm): string {
  if (term.kind === "fixed") return pnlCopy.rentFixed(formatMoney(term.amount));
  const percent = pnlCopy.rentPercentOf(formatRate(term.share), term.baseNames);
  return term.kind === "percent" ? percent : pnlCopy.rentGreater(formatMoney(term.amount), percent);
}

export const termsText = (terms: readonly RentTerm[]): string => terms.map(termText).join(", ועוד ");
