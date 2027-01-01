import { daysBetween } from "@/lib/debt-aging/schedule";

import { monthEnd } from "./payment-terms";
import { round2, type AgingBalance, type AgingCompany } from "./types";

/** Reut: a matching balance is fine for 35 days from the end of the invoice's month (2027-01-01); after that it should have been paid. */
export const MAX_DAYS_OPEN = 35;
/** Differences below a shekel are rounding. */
const TOLERANCE = 1;

/**
 * mismatch   — the two books disagree. Always reported.
 * overdue    — they agree, and more than 35 days passed since the end of the oldest month in it.
 * ok         — they agree and it is recent.
 * unverified — one of the two companies was not pulled today, so there is nothing to compare.
 */
export type PairStatus = "mismatch" | "overdue" | "ok" | "unverified";

export interface PairSide {
  companyId: string;
  companyName: string;
  /** What this company's books say the other one owes it; negative = it owes. */
  balance: number;
  oldestOpenDate: string | null;
  accounts: string[];
  syncedToday: boolean;
}

export interface CompanyPair {
  key: string;
  sides: [PairSide, PairSide];
  difference: number;
  /** Days since the end of the month of the oldest open movement on either side; 0 while that month still runs. */
  daysOpen: number;
  status: PairStatus;
}

export interface MappedAccount extends AgingBalance {
  companyName: string;
  counterCompanyId: string | null;
  /** The counter company was recognised by its name, not chosen by the office. */
  guessed: boolean;
}

/** "ש.מ. מינה טומאי (ניהול מותג) בע״מ" and 'ש.מ מינה טומאי (ניהול מותג) בע"מ' are one company. "(ניהול מותג)" stays: it tells two companies apart. */
export function normalizeCompanyName(name: string): string {
  return name
    .replace(/["'״׳.]/g, "")
    .replace(/\s*בעמ\s*$/, "")
    .replace(/[()\-–]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The company an account is named after, when exactly one company carries that name. */
export function guessCounterCompany(row: AgingBalance, companies: readonly AgingCompany[]): string | null {
  const names = new Set([row.accountName, row.accountKey].map(normalizeCompanyName));
  const hits = companies.filter((c) => c.companyId !== row.companyId && names.has(normalizeCompanyName(c.nameHe)));
  return hits.length === 1 ? hits[0].companyId : null;
}

function buildSide(company: AgingCompany, rows: readonly MappedAccount[], syncedToday: boolean): PairSide {
  return {
    companyId: company.companyId,
    companyName: company.nameHe,
    balance: round2(rows.reduce((sum, r) => sum + r.openAmount, 0)),
    oldestOpenDate: rows.map((r) => r.oldestOpenDate).sort()[0] ?? null,
    accounts: rows.map((r) => r.accountName),
    syncedToday,
  };
}

function pairStatus(sides: readonly PairSide[], difference: number, daysOpen: number): PairStatus {
  if (sides.some((s) => !s.syncedToday)) return "unverified";
  if (Math.abs(difference) >= TOLERANCE) return "mismatch";
  return daysOpen > MAX_DAYS_OPEN ? "overdue" : "ok";
}

const ORDER: Record<PairStatus, number> = { mismatch: 0, overdue: 1, unverified: 2, ok: 3 };

/** Sets each company's balance with the other against the mirror one. In agreeing books the two add up to zero. */
export function buildPairs(
  accounts: readonly MappedAccount[],
  companies: readonly AgingCompany[],
  syncedToday: ReadonlySet<string>,
  today: string
): CompanyPair[] {
  const byId = new Map(companies.map((c) => [c.companyId, c]));
  const groups = new Map<string, MappedAccount[]>();
  for (const a of accounts) {
    if (!a.counterCompanyId || !byId.has(a.counterCompanyId) || !byId.has(a.companyId)) continue;
    const key = [a.companyId, a.counterCompanyId].sort().join("|");
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  const pairs = [...groups].flatMap(([key, rows]): CompanyPair[] => {
    const sides = key.split("|").map((id) => {
      const company = byId.get(id);
      if (!company) throw new Error(`Unknown company in pair ${key}`);
      return buildSide(company, rows.filter((r) => r.companyId === id), syncedToday.has(id));
    }) as [PairSide, PairSide];
    const difference = round2(sides[0].balance + sides[1].balance);
    const settled = sides.every((s) => Math.abs(s.balance) < TOLERANCE);
    if (settled) return [];
    const oldest = sides.map((s) => s.oldestOpenDate).filter((d): d is string => d !== null).sort()[0];
    const daysOpen = oldest ? Math.max(0, daysBetween(monthEnd(oldest, 0), today)) : 0;
    return [{ key, sides, difference, daysOpen, status: pairStatus(sides, difference, daysOpen) }];
  });
  const size = (p: CompanyPair) => Math.max(...p.sides.map((s) => Math.abs(s.balance)));
  return pairs.sort((a, b) => ORDER[a.status] - ORDER[b.status] || size(b) - size(a));
}

/** The pairs that belong in the alert. */
export const isPairReportable = (pair: CompanyPair): boolean => pair.status === "mismatch" || pair.status === "overdue";
