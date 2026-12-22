import { addMonths } from "./months";

/**
 * What the report asks Reut to look at. Fixed rules, no settings: an expense
 * that normally comes and did not, and an amount far from the usual one.
 */

export type CellFlag = "missing" | "jump";

/** How far back the rules look. */
export const HISTORY_MONTHS = 12;
/** An account this regular over the year is expected every month; one that comes every second month is not. */
const REGULAR_MONTHS = 8;
/**
 * All of these filled is enough on its own (a new branch has no full year yet).
 * None of them filled means the account stopped, like a supplier who was replaced.
 */
const RECENT_MONTHS = 3;
/** Less than this is a rounding or a correction, not a month's invoice. */
const TRACE_AGOROT = 5_000;
const JUMP_SHARE = 0.5;
const JUMP_AGOROT = 200_000;

/** The months before `month`, newest first. */
export const historyOf = (month: string): string[] => Array.from({ length: HISTORY_MONTHS }, (_, i) => addMonths(month, -1 - i));

/** `history` holds agorot per month, newest first, in the same sign as `amount`. */
export function flagOf(amount: number, history: readonly number[], rules: { jump: boolean }): CellFlag | null {
  const recent = history.slice(0, RECENT_MONTHS);
  const isFilled = (a: number): boolean => Math.abs(a) >= TRACE_AGOROT;
  const steady = recent.length === RECENT_MONTHS && recent.every(isFilled);
  const regular = history.filter(isFilled).length >= REGULAR_MONTHS && recent.some(isFilled);
  if (amount === 0) return steady || regular ? "missing" : null;
  if (!rules.jump || !steady) return null;
  const average = recent.reduce((sum, a) => sum + a, 0) / RECENT_MONTHS;
  const distance = Math.abs(amount - average);
  return distance > JUMP_AGOROT && distance > Math.abs(average) * JUMP_SHARE ? "jump" : null;
}
