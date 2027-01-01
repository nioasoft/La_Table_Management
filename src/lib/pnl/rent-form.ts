import { pnlRentPartSchema } from "@/schemas/pnl";

import { typedAmount } from "./manual-amount";
import type { RentPart } from "./rent";

/** One part of a lease as it is being typed. What the chosen kind does not use is kept, so switching back loses nothing. */
export interface TypedPart {
  kind: RentPart["kind"];
  amount: string;
  /** 3 = 3%. */
  percent: string;
  /** Empty = all the income. */
  base: string[];
}

export const emptyPart = (): TypedPart => ({ kind: "percent", amount: "", percent: "", base: [] });

/** To a thousandth of a percent: 0.035 * 100 is not exactly 3.5. */
const asPercent = (share: number): string => String(Math.round(share * 1e5) / 1e3);

export const typedPart = (part: RentPart): TypedPart => ({
  kind: part.kind,
  amount: part.kind === "percent" ? "" : String(part.amount),
  percent: part.kind === "fixed" ? "" : asPercent(part.share),
  base: part.kind === "fixed" ? [] : (part.base ?? []),
});

/** null = something is missing or is not a number. */
export function partOf({ kind, amount, percent, base }: TypedPart): RentPart | null {
  const share = Math.round(Number(typedAmount(percent).replace("%", "")) * 1e3) / 1e5;
  const parsed = pnlRentPartSchema.safeParse({
    kind,
    ...(kind !== "percent" && { amount: Number(typedAmount(amount)) }),
    ...(kind !== "fixed" && { share, base: base.length > 0 ? base : null }),
  });
  return parsed.success ? parsed.data : null;
}
