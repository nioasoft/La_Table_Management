/**
 * Rent by the lease: what an account should come to in a month, worked out from terms Reut enters
 * per restaurant. Pure functions; amounts are agorot and costs are positive here.
 */

/** `base`: the income accounts the percent is taken from. null = all the income. */
export type RentPart =
  | { kind: "fixed"; amount: number }
  | { kind: "percent"; share: number; base: string[] | null }
  /** The minimum rent or the percent, whichever is higher. */
  | { kind: "greater"; amount: number; share: number; base: string[] | null };

export const RENT_PART_KINDS = ["percent", "fixed", "greater"] as const satisfies ReadonlyArray<RentPart["kind"]>;

/** One account's terms from a month on, until its next rule. The parts add up: one invoice can cover two restaurants. */
export interface RentRule {
  accountKey: string;
  fromMonth: string;
  parts: RentPart[];
  /** While Hashavshevet has nothing for a month that ended, the report counts the calculated rent. */
  fillMissing: boolean;
}

/** A part as it is shown: with the names of its income accounts. Money is in shekels. */
export type RentTerm = RentPart & { baseNames: string[] | null };

export interface RentPartResult {
  term: RentTerm;
  /** The income the percent was taken from. null = a fixed part. */
  income: number | null;
  amount: number;
}

export interface RentCalculation {
  expected: number;
  /** Empty for a column of several months: only their sum means something there. */
  parts: RentPartResult[];
}

/** Income keeps moving a little after the landlord's invoice, so a small distance is not a deviation. */
const TOLERANCE_SHARE = 0.02;
const TOLERANCE_AGOROT = 10_000;

/** The latest rule that already started. */
export function ruleFor(rules: readonly RentRule[], accountKey: string, month: string): RentRule | null {
  return rules
    .filter((r) => r.accountKey === accountKey && r.fromMonth <= month)
    .reduce<RentRule | null>((latest, r) => (latest === null || r.fromMonth > latest.fromMonth ? r : latest), null);
}

/**
 * Agorot per part. null = can not be told: a percent of income nobody posted yet says nothing.
 * `incomeOf(null)` is all the income.
 */
export function rentOf(parts: readonly RentPart[], incomeOf: (base: string[] | null) => number): Array<{ income: number | null; amount: number }> | null {
  const results = parts.map((part) => {
    if (part.kind === "fixed") return { income: null, amount: Math.round(part.amount * 100) };
    const income = incomeOf(part.base);
    const percent = Math.round(income * part.share);
    return { income, amount: part.kind === "greater" ? Math.max(Math.round(part.amount * 100), percent) : percent };
  });
  return results.length === 0 || results.some((r) => r.income !== null && r.income <= 0) ? null : results;
}

/** `cost` is what was booked. Nothing booked is missing, whatever the months before it looked like. */
export function rentFlag(cost: number, expected: number): "missing" | "offRent" | null {
  if (cost === 0) return "missing";
  return Math.abs(cost - expected) > Math.max(TOLERANCE_AGOROT, expected * TOLERANCE_SHARE) ? "offRent" : null;
}
