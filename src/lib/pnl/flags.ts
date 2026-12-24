import { addMonths } from "./months";

/**
 * What the report asks Reut to look at. Fixed rules, no settings: an expense
 * that normally comes and did not, and an amount far from the usual one.
 */

export type CellFlag = "missing" | "jump";

/** How far back the rules look. */
export const HISTORY_MONTHS = 12;
/** An account this regular over the year is expected every month; one that comes every second month has its own rule. */
const REGULAR_MONTHS = 8;
/**
 * All of these filled is enough on its own (a new branch has no full year yet).
 * None of them filled means the account stopped, like a supplier who was replaced.
 */
const RECENT_MONTHS = 3;
/** Less than this is a rounding or a correction, not a month's invoice. */
const TRACE_AGOROT = 5_000;
/** Some bills come every second month: this many of them show a rhythm, if most of the gaps between them are the same. */
const PERIODIC_BILLS = 4;
const PERIODIC_SHARE = 0.6;
/** Water is billed every second month. */
const WATER_BILL_MONTHS = 2;
const WATER = /(^|\s)מים(\s|$)/;
const JUMP_SHARE = 0.5;
const JUMP_AGOROT = 200_000;

/** The months before `month`, newest first. */
export const historyOf = (month: string): string[] => Array.from({ length: HISTORY_MONTHS }, (_, i) => addMonths(month, -1 - i));

/** By the account's name in Hashavshevet. The whole word: "תשלומים" is not water. */
export const isWaterAccount = (accountName: string): boolean => WATER.test(accountName);

const isFilled = (agorot: number): boolean => Math.abs(agorot) >= TRACE_AGOROT;

/** True when a bill that comes every few months is due by now. Two full rounds without one means it stopped. */
function isPeriodicDue(history: readonly number[]): boolean {
  const bills = history.flatMap((a, i) => (isFilled(a) ? [i + 1] : []));
  if (bills.length < PERIODIC_BILLS) return false;
  const gaps = bills.slice(1).map((monthsAgo, i) => monthsAgo - bills[i]);
  const usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  const sameShare = gaps.filter((g) => g === usual).length / gaps.length;
  return usual > 1 && sameShare >= PERIODIC_SHARE && bills[0] >= usual && bills[0] < usual * 2;
}

/** Reut fills in an estimate for the month between two bills, so every empty month is marked. Two full rounds without a bill means it stopped. */
function isWaterMissing(history: readonly number[]): boolean {
  return history.slice(0, WATER_BILL_MONTHS * 2 - 1).some(isFilled);
}

/**
 * `history` holds agorot per month, newest first, in the same sign as `amount`.
 * Purchases follow no rhythm and move with sales, so only an `expense` gets the periodic and the jump rule.
 */
export function flagOf(amount: number, history: readonly number[], rules: { expense: boolean; water: boolean }): CellFlag | null {
  if (rules.water && amount === 0) return isWaterMissing(history) ? "missing" : null;
  const recent = history.slice(0, RECENT_MONTHS);
  const steady = recent.length === RECENT_MONTHS && recent.every(isFilled);
  const regular = history.filter(isFilled).length >= REGULAR_MONTHS && recent.some(isFilled);
  if (amount === 0) return steady || regular || (rules.expense && isPeriodicDue(history)) ? "missing" : null;
  if (!rules.expense || !steady) return null;
  const average = recent.reduce((sum, a) => sum + a, 0) / RECENT_MONTHS;
  const distance = Math.abs(amount - average);
  return distance > JUMP_AGOROT && distance > Math.abs(average) * JUMP_SHARE ? "jump" : null;
}
