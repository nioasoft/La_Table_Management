/**
 * The three agings Reut asked for on 2026-12-31, each one a Hashavshevet sort
 * code: customers (100), suppliers (200) and intercompany accounts (250).
 * The network-commission aging (sort code 102) lives in src/lib/debt-aging.
 */
export const AGING_KINDS = ["customers", "suppliers", "intercompany"] as const;
export type AgingKind = (typeof AGING_KINDS)[number];

/** The agings that go out as an internal report, not as reminders. */
export type AgingReportKind = Exclude<AgingKind, "customers">;

/**
 * When an unpaid supplier invoice counts as late:
 * previous_month    — any invoice from before the current month. The default (Reut, 2027-01-01): a
 *                     payment is posted in the middle of the next month with a future value date,
 *                     so by then the account is closed.
 * after_payment_day — invoices of month M are late only after a fixed day of M+2.
 */
export const SUPPLIER_RULES = ["previous_month", "after_payment_day"] as const;
export type SupplierRule = (typeof SUPPLIER_RULES)[number];

/** Below this an amount is rounding dust. */
export const MIN_AMOUNT = 10;

/** One account of one company, as last pulled. Positive = the account owes the company. */
export interface AgingBalance {
  companyId: string;
  accountKey: string;
  accountName: string;
  openAmount: number;
  oldestOpenDate: string;
  oldestReference: string | null;
  /** Suppliers only: invoice totals of the last months, by value month (YYYY-MM). */
  recentCredits: Record<string, number> | null;
}

export interface AgingCompany {
  companyId: string;
  nameHe: string;
  sendingEnabled: boolean;
  reportEmail: string | null;
  syncedAt: Date | null;
  syncError: string | null;
}

export function isAgingKind(value: string): value is AgingKind {
  return (AGING_KINDS as readonly string[]).includes(value);
}

export const round2 = (n: number): number => Math.round(n * 100) / 100;
