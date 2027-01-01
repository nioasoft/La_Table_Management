/** Plain ASCII output: render inside dir="ltr", or a minus sign jumps to the wrong side in Hebrew. */

const EMPTY = "–";
/** `+ 0` turns -0 into 0. */
const roundTo = (value: number, digits: number): number => Math.round(value * 10 ** digits) / 10 ** digits + 0;

const fixed = (value: number, digits: number): string =>
  roundTo(value, digits).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const formatAmount = (amount: number): string => (amount === 0 ? EMPTY : fixed(amount, 0));
export const formatExact = (amount: number): string => fixed(amount, 2);
export const formatShare = (share: number | null): string => (share === null ? "" : `${fixed(share * 100, 1)}%`);
/** Up or down against last year. The arrow is there because a share stands right beside it. */
export function formatChange(change: number | null): string {
  if (change === null) return "";
  const percent = roundTo(change * 100, 1);
  return percent === 0 ? formatShare(0) : `${percent > 0 ? "↑" : "↓"} ${formatShare(Math.abs(change))}`;
}
/** A target is a round number almost always: 31%, not 31.0%. */
export const formatTarget = (target: number): string => `${roundTo(target * 100, 1)}%`;

/** A lease's percent and sum, with no more digits than they have: 3%, 3.25%, 12,500. */
export const formatRate = (share: number): string => `${roundTo(share * 100, 3)}%`;
export const formatMoney = (amount: number): string => roundTo(amount, 2).toLocaleString("en-US");

/** A moment stored in UTC, as it was in Israel. */
export const formatMoment = (iso: string): string =>
  new Date(iso).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" });
