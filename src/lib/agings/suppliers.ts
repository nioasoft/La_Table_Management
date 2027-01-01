import type { LedgerMovement } from "@/lib/pnl/parse-reports";

import { MIN_AMOUNT, round2, type AgingBalance, type SupplierRule } from "./types";

/**
 * Supplier balances Reut wants reported (2026-12-31):
 * paid_no_invoice — the supplier's account is in debit: money left the bank and no invoice came. Always reported.
 * late            — an unpaid invoice past the cutoff.
 * check_matching  — an old movement is still open, but newer invoices cover the whole balance: most
 *                   likely a payment that was never matched. Shown on the screen, left out of the email.
 * current         — everything unpaid is recent.
 */
export type SupplierStatus = "paid_no_invoice" | "late" | "check_matching" | "current";

export interface SupplierRow extends AgingBalance {
  status: SupplierStatus;
  /** What the status is about: the debit, or the part of the balance past the cutoff. */
  reportedAmount: number;
}

/** How many months of invoices the pull keeps: enough for the furthest cutoff. */
const MONTHS_BACK = 2;

const monthIndex = (iso: string): number => {
  const [y, m] = iso.split("-").map(Number);
  return y * 12 + (m - 1);
};
const firstOfMonth = (index: number): string => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;

/** Invoices dated before this day are late. Always the first of a month. */
export function supplierCutoff(today: string, rule: SupplierRule, paymentDay: number): string {
  const now = monthIndex(today);
  if (rule === "previous_month") return firstOfMonth(now);
  const day = Number(today.slice(8, 10));
  return firstOfMonth(day > paymentDay ? now - 1 : now - 2);
}

/** The first day the ledger is read from. */
export function recentCreditsFrom(today: string): string {
  return firstOfMonth(monthIndex(today) - MONTHS_BACK);
}

/** Invoices (credits) of every account, by value month. */
export function creditsByMonth(movements: readonly LedgerMovement[]): Map<string, Record<string, number>> {
  const result = new Map<string, Record<string, number>>();
  for (const m of movements) {
    if (m.amount <= 0) continue;
    const months = result.get(m.accountKey) ?? {};
    months[m.month] = round2((months[m.month] ?? 0) + m.amount);
    result.set(m.accountKey, months);
  }
  return result;
}

/**
 * The aging report gives one total per account. Payments settle the oldest
 * invoices first, so whatever the balance holds beyond the invoices since the
 * cutoff is late.
 */
export function classifySupplier(row: AgingBalance, cutoff: string): SupplierRow {
  if (row.openAmount >= MIN_AMOUNT) return { ...row, status: "paid_no_invoice", reportedAmount: row.openAmount };
  const owed = -row.openAmount;
  const recent = Object.entries(row.recentCredits ?? {})
    .filter(([month]) => month >= cutoff.slice(0, 7))
    .reduce((sum, [, amount]) => sum + amount, 0);
  const late = round2(Math.max(0, owed - recent));
  if (late >= MIN_AMOUNT) return { ...row, status: "late", reportedAmount: late };
  if (owed >= MIN_AMOUNT && row.oldestOpenDate < cutoff) return { ...row, status: "check_matching", reportedAmount: owed };
  return { ...row, status: "current", reportedAmount: owed };
}

const ORDER: Record<SupplierStatus, number> = { paid_no_invoice: 0, late: 1, check_matching: 2, current: 3 };

export function classifySuppliers(rows: readonly AgingBalance[], cutoff: string): SupplierRow[] {
  return rows
    .filter((r) => Math.abs(r.openAmount) >= MIN_AMOUNT)
    .map((r) => classifySupplier(r, cutoff))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.reportedAmount - a.reportedAmount);
}

/** The rows that belong in the bookkeeper's email. */
export const isReportable = (row: SupplierRow): boolean => row.status === "paid_no_invoice" || row.status === "late";
