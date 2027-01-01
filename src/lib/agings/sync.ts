import { parseAgingRows, type AgingDebt } from "@/lib/debt-aging/parse-aging";
import { agingOverrides } from "@/lib/debt-aging/sync";
import { reportParam, runReport, toReportDate, type ReportDefinition } from "@/lib/hconnect-reports";
import { balanceOverrides, ledgerOverrides } from "@/lib/pnl/hashavshevet-pull";
import { parseLedgerRows, parseTrialBalanceRows } from "@/lib/pnl/parse-reports";

import { agingCopy } from "./copy";
import { creditsByMonth, recentCreditsFrom } from "./suppliers";
import type { AgingBalance, AgingKind } from "./types";

export type AgingReportCode = "aging" | "ledger" | "trial_balance";

export interface SyncCompany {
  companyId: string;
  fileName: string;
  nameHe: string;
  sortCode: number;
}

export interface AgingSyncStore {
  getReport(code: AgingReportCode): Promise<ReportDefinition | null>;
  /** The companies of this aging, longest without a pull first. */
  listCompanies(kind: AgingKind): Promise<SyncCompany[]>;
  /** Replaces the company's whole snapshot and stamps synced_at, clearing the error. */
  replaceBalances(kind: AgingKind, companyId: string, rows: readonly AgingBalance[], syncedAt: Date): Promise<void>;
  /** Keeps the old snapshot and records why. */
  markFailed(kind: AgingKind, companyId: string, message: string): Promise<void>;
}

export type AgingSyncResult = { companyId: string; companyName: string } & (
  | { kind: "ok"; accounts: number }
  | { kind: "failed"; message: string }
);

interface SyncOptions {
  today: string;
  companyId?: string;
  run?: typeof runReport;
  now?: () => Date;
  /** No company is started after this long, so the function never dies in the middle of one. */
  budgetMs?: number;
}

/** Three calls of CALL_TIMEOUT_MS after the budget still fit in the routes' 300 seconds. */
const DEFAULT_BUDGET_MS = 150_000;
const CALL_TIMEOUT_MS = 40_000;

/** A failed pull, with a message meant for the screen. */
class SyncError extends Error {}

interface Definitions {
  aging: ReportDefinition;
  ledger: ReportDefinition | null;
  balance: ReportDefinition | null;
}

/** Both reports take the sort-code range in the same two parameters. */
const onlySortCode = (overrides: Record<string, string>, sortCode: number): Record<string, string> => ({
  ...overrides,
  [reportParam(0)]: String(sortCode),
  [reportParam(1)]: String(sortCode),
});

/** Movements can carry a later value date (an invoice typed ahead), and they count as recent. */
const endOfNextYear = (today: string): string => `${Number(today.slice(0, 4)) + 1}-12-31`;

const REPORT_DATE = /^\d{2}\/\d{2}\/\d{4}$/;

/**
 * Suppliers only. Payments are posted ahead with a future value date (Reut,
 * 2027-01-01), so the report's end dates must not stop at today or a paid
 * invoice would look open. Parameters 5 and 7 close the ranges that 4 and 6
 * open; one that holds no date is left as Hashavshevet defined it.
 */
function includeFuturePayments(def: ReportDefinition, today: string): Record<string, string> {
  const ends = [reportParam(5), reportParam(7)];
  return Object.fromEntries(
    def.paramsData
      .filter((p) => ends.includes(p.p_name) && REPORT_DATE.test(p.defVal ?? ""))
      .map((p) => [p.p_name, toReportDate(endOfNextYear(today))])
  );
}

async function pullRows(
  run: typeof runReport,
  company: SyncCompany,
  def: ReportDefinition,
  overrides: Record<string, string>
): Promise<unknown[]> {
  const outcome = await run(company.fileName, def, overrides, { timeoutMs: CALL_TIMEOUT_MS });
  if (outcome.kind === "ok") return outcome.rows;
  throw new SyncError(outcome.kind === "no_permission" ? agingCopy.noPermission : agingCopy.reportError(outcome.message));
}

function parseOrFail<T>(parse: () => T): T {
  try {
    return parse();
  } catch (e) {
    throw new SyncError(e instanceof Error ? e.message : String(e));
  }
}

/** Account names are a nicety: the aging report has only keys, and without names the screen shows those. */
async function pullNames(
  run: typeof runReport,
  company: SyncCompany,
  def: ReportDefinition | null,
  today: string
): Promise<Map<string, string>> {
  if (!def) return new Map();
  try {
    const overrides = onlySortCode(balanceOverrides("2015-01-01", endOfNextYear(today)), company.sortCode);
    const rows = parseTrialBalanceRows(await pullRows(run, company, def, overrides));
    return new Map(rows.filter((r) => r.name).map((r) => [r.accountKey, r.name]));
  } catch (e) {
    console.warn(
      JSON.stringify({ event: "agings.names_unavailable", companyId: company.companyId, error: String(e).slice(0, 200) })
    );
    return new Map();
  }
}

/** Suppliers only. A failure here fails the company: without it every new invoice would look late. */
async function pullRecentCredits(
  run: typeof runReport,
  company: SyncCompany,
  def: ReportDefinition | null,
  today: string
): Promise<Map<string, Record<string, number>>> {
  if (!def) throw new SyncError(agingCopy.noReportDefinition);
  const overrides = onlySortCode(
    ledgerOverrides(recentCreditsFrom(today), endOfNextYear(today)),
    company.sortCode
  );
  const rows = await pullRows(run, company, def, overrides);
  return parseOrFail(() => creditsByMonth(parseLedgerRows(rows)));
}

async function pullCompany(
  kind: AgingKind,
  company: SyncCompany,
  defs: Definitions,
  today: string,
  run: typeof runReport
): Promise<AgingBalance[]> {
  const agingRows = await pullRows(run, company, defs.aging, {
    ...agingOverrides(company.sortCode),
    ...(kind === "suppliers" ? includeFuturePayments(defs.aging, today) : {}),
  });
  const debts: AgingDebt[] = parseOrFail(() => parseAgingRows(agingRows));
  if (debts.length === 0) return [];
  const names = await pullNames(run, company, defs.balance, today);
  const credits = kind === "suppliers" ? await pullRecentCredits(run, company, defs.ledger, today) : null;
  return debts.map((d) => ({
    companyId: company.companyId,
    accountKey: d.accountKey,
    accountName: names.get(d.accountKey) ?? d.accountKey,
    openAmount: d.openAmount,
    oldestOpenDate: d.oldestOpenDate,
    oldestReference: d.oldestReference,
    recentCredits: credits ? credits.get(d.accountKey) ?? {} : null,
  }));
}

/** Pulls one aging from every company (or from one), one company at a time. Never writes to Hashavshevet. */
export async function syncAgings(kind: AgingKind, store: AgingSyncStore, opts: SyncOptions): Promise<AgingSyncResult[]> {
  const { today, companyId, run = runReport, now = () => new Date(), budgetMs = DEFAULT_BUDGET_MS } = opts;
  const [aging, balance, ledger, all] = await Promise.all([
    store.getReport("aging"),
    store.getReport("trial_balance"),
    kind === "suppliers" ? store.getReport("ledger") : Promise.resolve(null),
    store.listCompanies(kind),
  ]);
  const companies = companyId ? all.filter((c) => c.companyId === companyId) : all;
  const startedAt = now().getTime();
  const results: AgingSyncResult[] = [];

  for (const company of companies) {
    const ids = { companyId: company.companyId, companyName: company.nameHe };
    try {
      if (!aging) throw new SyncError(agingCopy.noReportDefinition);
      if (now().getTime() - startedAt > budgetMs) throw new SyncError(agingCopy.outOfTime);
      const rows = await pullCompany(kind, company, { aging, balance, ledger }, today, run);
      await store.replaceBalances(kind, company.companyId, rows, now());
      results.push({ ...ids, kind: "ok", accounts: rows.length });
    } catch (e) {
      const message = e instanceof SyncError ? e.message : agingCopy.saveError;
      if (!(e instanceof SyncError)) {
        // The name only: a query error's message carries the row values.
        console.error(
          JSON.stringify({ event: "agings.save_failed", kind, companyId: company.companyId, error: e instanceof Error ? e.name : typeof e })
        );
      }
      await store.markFailed(kind, company.companyId, message);
      results.push({ ...ids, kind: "failed", message });
    }
  }
  return results;
}
