import type { BankCredit, BkmvTransaction, MonthlyBreakdown, MonthlyBreakdownEntry } from './types';
import { SUPPLIER_SKIP_PATTERNS } from './constants';
import { formatLocalDate, formatYearMonth } from './formatters';

/**
 * The supplier a BKMV name counts toward — only when matched 100% (exact or
 * manual). A fuzzy suggestion stays a suggestion until someone confirms it
 * (Reut, 2026-10-18: "אם הספק לא מותאם 100% במבנה אחיד שלא יופיע לי בדוח
 * התאמות"). Before this, a fuzzy match leaked into the breakdown whenever it
 * was rebuilt from stored matches — e.g. "קינג קו" → וונג שו at 65%.
 */
export function trustedSupplierId(match: {
  matchedSupplierId: string | null;
  confidence: number;
  matchType: string;
}): string | null {
  if (!match.matchedSupplierId) return null;
  return match.confidence === 1 || match.matchType === "manual"
    ? match.matchedSupplierId
    : null;
}

/**
 * Build monthly breakdown from transactions
 * Groups credit transactions by month and supplier name
 */
export function buildMonthlyBreakdown(
  transactions: BkmvTransaction[],
  supplierIdMap?: Map<string, string | null>
): MonthlyBreakdown {
  const breakdown: Record<string, Map<string, { amount: number; count: number; bankCredits: BankCredit[] }>> = {};

  for (const tx of transactions) {
    if (tx.side !== 'credit' || tx.amount === 0 || tx.isCancelledPayment) {
      continue;
    }

    const counterparty = tx.counterpartyName.toLowerCase();
    if (SUPPLIER_SKIP_PATTERNS.some(pattern => counterparty.includes(pattern.toLowerCase()))) {
      continue;
    }

    const supplierKey = tx.counterpartyName.trim();
    if (!supplierKey) continue;

    const monthKey = formatYearMonth(tx.documentDate);

    if (!breakdown[monthKey]) {
      breakdown[monthKey] = new Map();
    }

    const current = breakdown[monthKey].get(supplierKey);
    const bankCredits = tx.isBankCredit
      ? [{ date: formatLocalDate(tx.documentDate), amount: tx.amount }]
      : [];
    if (current) {
      current.amount += tx.amount;
      current.count++;
      current.bankCredits.push(...bankCredits);
    } else {
      breakdown[monthKey].set(supplierKey, { amount: tx.amount, count: 1, bankCredits });
    }
  }

  const result: MonthlyBreakdown = {};

  for (const [month, suppliers] of Object.entries(breakdown)) {
    result[month] = [];
    for (const [supplierName, data] of suppliers.entries()) {
      result[month].push({
        supplierId: supplierIdMap?.get(supplierName) ?? null,
        supplierName,
        amount: data.amount,
        transactionCount: data.count,
        ...(data.bankCredits.length > 0 && { bankCredits: data.bankCredits }),
      });
    }
    result[month].sort((a, b) => b.amount - a.amount);
  }

  return result;
}

/**
 * Get amount for a specific supplier in a specific period from monthly breakdown
 */
export function getAmountForPeriod(
  monthlyBreakdown: MonthlyBreakdown | undefined,
  supplierId: string,
  periodStart: string,
  periodEnd: string
): number | null {
  if (!monthlyBreakdown) return null;

  let total = 0;
  let hasData = false;

  const startMonth = periodStart.slice(0, 7);
  const endMonth = periodEnd.slice(0, 7);

  for (const [month, suppliers] of Object.entries(monthlyBreakdown)) {
    if (month >= startMonth && month <= endMonth) {
      const matches = suppliers.filter(s => s.supplierId === supplierId);
      for (const match of matches) {
        total += match.amount;
        hasData = true;
      }
    }
  }

  return hasData ? total : null;
}

/** The supplier's flagged bank credits in the period, oldest first. */
export function getBankCreditsForPeriod(
  monthlyBreakdown: MonthlyBreakdown,
  supplierId: string,
  periodStart: string,
  periodEnd: string
): BankCredit[] {
  return Object.entries(monthlyBreakdown)
    .filter(([month]) => month >= periodStart.slice(0, 7) && month <= periodEnd.slice(0, 7))
    .flatMap(([, entries]) => entries)
    .filter((entry) => entry.supplierId === supplierId)
    .flatMap((entry) => entry.bankCredits ?? [])
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Merge monthly breakdown from a new file into existing breakdown
 */
export function mergeMonthlyBreakdown(
  existing: MonthlyBreakdown | undefined,
  newData: MonthlyBreakdown
): MonthlyBreakdown {
  if (!existing) {
    return { ...newData };
  }

  const result = { ...existing };

  for (const [month, suppliers] of Object.entries(newData)) {
    result[month] = suppliers;
  }

  return result;
}

/**
 * Canonical signature of a month's entries — order-independent, since
 * buildMonthlyBreakdown sorts by amount and that order is not stable across files.
 */
function monthSignature(entries: MonthlyBreakdownEntry[]): string {
  return entries
    .map(
      (e) =>
        `${e.supplierId ?? ""}|${e.supplierName}|${e.amount}|${e.transactionCount}`
    )
    .sort()
    .join("\n");
}

/**
 * Month keys in `incoming` whose entries differ from `existing` (added or changed).
 *
 * מבנה אחיד files are cumulative from January, so most months in a new upload
 * repeat data already stored. Callers use this to react only to real changes
 * (e.g. flagging reconciliation sessions stale) instead of to the file's span.
 *
 * supplierId is part of the comparison on purpose: it flips from null to an id
 * when an alias is added, and getAmountForPeriod filters by it — so that IS a
 * change to the franchisee's amounts.
 */
export function changedMonths(
  existing: MonthlyBreakdown | undefined,
  incoming: MonthlyBreakdown
): string[] {
  return Object.entries(incoming)
    .filter(([month, entries]) => {
      const before = existing?.[month];
      return !before || monthSignature(before) !== monthSignature(entries);
    })
    .map(([month]) => month)
    .sort();
}

/** Amounts are whole agorot; a smaller gap is float noise from summing them. */
const HALF_AGORA = 0.005;

const sumBy = (
  entries: MonthlyBreakdownEntry[],
  key: (e: MonthlyBreakdownEntry) => string | null
): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const e of entries) {
    const k = key(e);
    if (k) totals.set(k, (totals.get(k) ?? 0) + e.amount);
  }
  return totals;
};

const differs = (a: number | undefined, b: number | undefined): boolean =>
  a === undefined || b === undefined ? a !== b : !(Math.abs(a - b) < HALF_AGORA);

/**
 * Suppliers whose amount differs between `before` and `after` in `months`, or
 * null when that can't be told for sure — the caller must then treat EVERY
 * supplier as changed, because a missed rebuild leaves wrong money on screen.
 * Null when a month is missing on either side, or when anything changed in an
 * entry that had no supplier (its amount, or a null id resolving to one).
 */
export function changedSupplierIds(
  before: MonthlyBreakdown | undefined,
  after: MonthlyBreakdown,
  months: string[]
): string[] | null {
  const changed = new Set<string>();
  for (const month of months) {
    const old = before?.[month];
    const now = after[month];
    if (!old || !now) return null;

    const unlinked = (e: MonthlyBreakdownEntry) => (e.supplierId ? null : e.supplierName);
    const oldUnlinked = sumBy(old, unlinked);
    const nowUnlinked = sumBy(now, unlinked);
    for (const [name, amount] of oldUnlinked) {
      if (differs(amount, nowUnlinked.get(name))) return null;
    }
    // A name that lost its supplier is fine: that supplier's total drops below.
    const wasLinked = new Set(old.filter((e) => e.supplierId).map((e) => e.supplierName));
    for (const name of nowUnlinked.keys()) {
      if (!oldUnlinked.has(name) && !wasLinked.has(name)) return null;
    }

    const oldTotals = sumBy(old, (e) => e.supplierId);
    const nowTotals = sumBy(now, (e) => e.supplierId);
    for (const id of new Set([...oldTotals.keys(), ...nowTotals.keys()])) {
      if (differs(oldTotals.get(id), nowTotals.get(id))) changed.add(id);
    }
  }
  return [...changed];
}

/**
 * Collapse a sorted list of "YYYY-MM" keys into [firstMonth, lastMonth] runs of
 * consecutive months. ["2026-01","2026-04","2026-05"] → [[01,01],[04,05]].
 * Lets callers act on gappy month sets without dragging the gap along.
 */
export function groupIntoConsecutiveRuns(
  months: string[]
): Array<[string, string]> {
  const monthIndex = (m: string) => {
    const [y, mm] = m.split("-").map(Number);
    return y * 12 + mm;
  };

  const runs: Array<[string, string]> = [];
  for (const month of months) {
    const last = runs[runs.length - 1];
    if (last && monthIndex(month) === monthIndex(last[1]) + 1) {
      last[1] = month;
    } else {
      runs.push([month, month]);
    }
  }
  return runs;
}

/**
 * Split a MonthlyBreakdown by year
 */
export function groupMonthlyBreakdownByYear(
  breakdown: MonthlyBreakdown
): Map<number, MonthlyBreakdown> {
  const byYear = new Map<number, MonthlyBreakdown>();

  for (const [monthKey, entries] of Object.entries(breakdown)) {
    const year = parseInt(monthKey.slice(0, 4), 10);
    if (isNaN(year)) continue;

    if (!byYear.has(year)) {
      byYear.set(year, {});
    }
    byYear.get(year)![monthKey] = entries;
  }

  return byYear;
}

/**
 * Aggregate supplier matches from a MonthlyBreakdown
 */
export function aggregateSupplierMatchesFromBreakdown(
  breakdown: MonthlyBreakdown
): Array<{
  bkmvName: string;
  amount: number;
  transactionCount: number;
  matchedSupplierId: string | null;
  matchedSupplierName: string | null;
}> {
  const supplierMap = new Map<
    string,
    {
      amount: number;
      transactionCount: number;
      supplierId: string | null;
    }
  >();

  for (const entries of Object.values(breakdown)) {
    for (const entry of entries) {
      const existing = supplierMap.get(entry.supplierName);
      if (existing) {
        existing.amount += entry.amount;
        existing.transactionCount += entry.transactionCount;
        if (!existing.supplierId && entry.supplierId) {
          existing.supplierId = entry.supplierId;
        }
      } else {
        supplierMap.set(entry.supplierName, {
          amount: entry.amount,
          transactionCount: entry.transactionCount,
          supplierId: entry.supplierId,
        });
      }
    }
  }

  return Array.from(supplierMap.entries())
    .map(([bkmvName, data]) => ({
      bkmvName,
      amount: data.amount,
      transactionCount: data.transactionCount,
      matchedSupplierId: data.supplierId,
      matchedSupplierName: null,
    }))
    .sort((a, b) => b.amount - a.amount);
}
