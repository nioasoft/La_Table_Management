/** How a manual amount is typed: the final amount, or how much to add to or take off what Hashavshevet has. */
export const AMOUNT_MODES = ["final", "add", "subtract"] as const;
export type AmountMode = (typeof AMOUNT_MODES)[number];

export const typedAmount = (text: string): string => text.replace(/[,₪\s]/g, "");

/**
 * The amount to save, as the report shows it. null = nothing typed; NaN = not an amount.
 * A minus is part of a final amount only (a credit): "take off -100" could mean either thing.
 */
export function manualAmountOf(mode: AmountMode, text: string, ledger: number): number | null {
  const typed = typedAmount(text);
  if (typed === "") return null;
  const amount = Number(typed);
  if (mode === "final") return amount;
  if (!(amount >= 0)) return NaN;
  const agorot = Math.round(ledger * 100) + (mode === "add" ? 1 : -1) * Math.round(amount * 100);
  return agorot / 100;
}
