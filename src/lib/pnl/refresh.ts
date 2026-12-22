import { runReport, type ReportDefinition } from "@/lib/hconnect-reports";

import { pnlCopy } from "./copy";
import { PullError, pullYear, type YearPull } from "./hashavshevet-pull";
import type { LedgerMovement } from "./parse-reports";

export interface PnlCompany {
  id: string;
  fileName: string;
  nameHe: string;
}

export interface PnlAccount {
  accountKey: string;
  name: string;
  /** null = no balance ever told it (year-end accounts such as depreciation). */
  sortCode: number | null;
}

type AccountRef = Pick<PnlAccount, "accountKey" | "name">;

/** What Reut sees after a refresh: what is new, what moved, and what still has no section. */
export interface RefreshSummary {
  newAccounts: AccountRef[];
  movedAccounts: Array<AccountRef & { from: number; to: number }>;
  unmappedSortCodes: number[];
  accountsWithoutSortCode: AccountRef[];
}

export interface RefreshPayload {
  refreshId: string;
  companyId: string;
  /** Every stored movement of these years is replaced. */
  years: number[];
  movements: LedgerMovement[];
  accounts: PnlAccount[];
  summary: RefreshSummary;
}

export interface PnlRefreshStore {
  getReport(code: "ledger" | "trial_balance"): Promise<ReportDefinition | null>;
  /** null when the company does not exist or has no P&L report. */
  getCompany(companyId: string): Promise<PnlCompany | null>;
  /** Takes the company's refresh lock. null = another refresh is running. */
  startRefresh(companyId: string, userId: string): Promise<string | null>;
  knownAccounts(companyId: string): Promise<Map<string, number | null>>;
  mappedSortCodes(companyId: string): Promise<Set<number>>;
  /** One transaction: replace the years' movements, upsert the accounts, release the lock. */
  saveRefresh(payload: RefreshPayload): Promise<void>;
  /** Releases the lock and records why; the stored data stays as it was. */
  failRefresh(refreshId: string, message: string): Promise<void>;
}

export type RefreshResult =
  | { kind: "ok"; movements: number; accounts: number; summary: RefreshSummary }
  | { kind: "failed"; message: string }
  | { kind: "busy" }
  | { kind: "not_found" };

interface RefreshRequest {
  companyId: string;
  /** The report month's year; the year before it is pulled too, for the comparison. */
  year: number;
  userId: string;
  run?: typeof runReport;
}

/** Earlier pulls win: the report year's name and sort code are the current ones. */
function collectAccounts(pulls: readonly YearPull[], known: ReadonlyMap<string, number | null>): PnlAccount[] {
  const accounts = new Map<string, PnlAccount>();
  for (const pull of pulls)
    for (const a of pull.accounts)
      if (!accounts.has(a.accountKey)) accounts.set(a.accountKey, { accountKey: a.accountKey, name: a.name, sortCode: a.sortCode });
  for (const pull of pulls)
    for (const m of pull.movements)
      if (!accounts.has(m.accountKey))
        accounts.set(m.accountKey, { accountKey: m.accountKey, name: m.accountName, sortCode: known.get(m.accountKey) ?? null });
  return [...accounts.values()];
}

function summarize(
  accounts: readonly PnlAccount[],
  known: ReadonlyMap<string, number | null>,
  mapped: ReadonlySet<number>
): RefreshSummary {
  const ref = ({ accountKey, name }: PnlAccount): AccountRef => ({ accountKey, name });
  const codes = new Set(accounts.flatMap((a) => (a.sortCode === null ? [] : [a.sortCode])));
  return {
    // On a first refresh every account is new, which tells nothing.
    newAccounts: known.size === 0 ? [] : accounts.filter((a) => !known.has(a.accountKey)).map(ref),
    movedAccounts: accounts.flatMap((a) => {
      const from = known.get(a.accountKey) ?? null;
      return from !== null && a.sortCode !== null && from !== a.sortCode ? [{ ...ref(a), from, to: a.sortCode }] : [];
    }),
    unmappedSortCodes: [...codes].filter((c) => !mapped.has(c)).sort((a, b) => a - b),
    accountsWithoutSortCode: accounts.filter((a) => a.sortCode === null).map(ref),
  };
}

/**
 * Re-reads one company from Hashavshevet. Reut's own layer (names, sections)
 * is keyed by account, not by movement, so it survives every refresh. Any
 * failure leaves the stored data untouched.
 */
export async function refreshCompany(store: PnlRefreshStore, req: RefreshRequest): Promise<RefreshResult> {
  const { companyId, year, userId, run = runReport } = req;
  const company = await store.getCompany(companyId);
  if (!company) return { kind: "not_found" };
  const refreshId = await store.startRefresh(companyId, userId);
  if (!refreshId) return { kind: "busy" };

  try {
    const [ledger, balance] = await Promise.all([store.getReport("ledger"), store.getReport("trial_balance")]);
    if (!ledger || !balance) throw new PullError(pnlCopy.noReportDefinition);

    const current = await pullYear(run, company.fileName, { ledger, balance }, year);
    const previous = await pullYear(run, company.fileName, { ledger, balance }, year - 1);
    const pulls = [current, previous];
    const movements = pulls.flatMap((p) => p.movements.filter((m) => !m.isYearClosing));
    if (movements.length === 0) throw new PullError(pnlCopy.emptyPull);

    const [known, mapped] = await Promise.all([store.knownAccounts(companyId), store.mappedSortCodes(companyId)]);
    const accounts = collectAccounts(pulls, known);
    const summary = summarize(accounts, known, mapped);
    await store.saveRefresh({ refreshId, companyId, years: [year - 1, year], movements, accounts, summary });
    return { kind: "ok", movements: movements.length, accounts: accounts.length, summary };
  } catch (e) {
    const message = e instanceof PullError ? e.message : pnlCopy.saveError;
    // Never the raw message: a database error carries the rows it tried to write.
    if (!(e instanceof PullError))
      console.error(JSON.stringify({ event: "pnl.refresh_failed", companyId, refreshId, error: e instanceof Error ? e.name : typeof e }));
    await store.failRefresh(refreshId, message);
    return { kind: "failed", message };
  }
}
