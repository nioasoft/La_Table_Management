import { reportParam, runReport, type ReportDefinition } from "@/lib/hconnect-reports";

import { debtCopy } from "./copy";
import { matchDebtsToSuppliers, type MatchedDebt, type SupplierCode } from "./match";
import { parseAgingRows, type AgingDebt } from "./parse-aging";

/** The report's own default starts at 01/01/2026 and would hide older debts. */
const AGING_FROM = "01/01/2015";

export function agingOverrides(sortCode: number): Record<string, string> {
  return {
    [reportParam(0)]: String(sortCode),
    [reportParam(1)]: String(sortCode),
    [reportParam(4)]: AGING_FROM,
    [reportParam(6)]: AGING_FROM,
  };
}

export interface DebtCompany {
  id: string;
  fileName: string;
  nameHe: string;
  debtSortCode: number;
}

export interface DebtSyncStore {
  getAgingReport(): Promise<ReportDefinition | null>;
  listDebtCompanies(): Promise<DebtCompany[]>;
  listSupplierCodes(): Promise<SupplierCode[]>;
  /** Replaces the company's whole snapshot and stamps debtSyncedAt, clearing debtSyncError. */
  replaceCompanyDebts(companyId: string, debts: readonly MatchedDebt[], syncedAt: Date): Promise<void>;
  /** Keeps the old snapshot (reminders treat it as stale) and records why. */
  markSyncFailed(companyId: string, message: string): Promise<void>;
}

export type CompanySyncResult =
  | {
      companyId: string;
      companyName: string;
      kind: "ok";
      accounts: number;
      matched: number;
      unmatched: string[];
      ambiguous: string[];
    }
  | { companyId: string; companyName: string; kind: "failed"; message: string };

interface SyncOptions {
  run?: typeof runReport;
  now?: () => Date;
}

async function syncCompany(
  company: DebtCompany,
  report: ReportDefinition,
  suppliers: readonly SupplierCode[],
  store: DebtSyncStore,
  { run = runReport, now = () => new Date() }: SyncOptions
): Promise<CompanySyncResult> {
  const ids = { companyId: company.id, companyName: company.nameHe };
  const fail = async (message: string): Promise<CompanySyncResult> => {
    await store.markSyncFailed(company.id, message);
    return { ...ids, kind: "failed", message };
  };

  const outcome = await run(company.fileName, report, agingOverrides(company.debtSortCode));
  if (outcome.kind === "no_permission") return fail(debtCopy.noPermission);
  if (outcome.kind === "error") return fail(debtCopy.reportError(outcome.message));

  let debts: AgingDebt[];
  try {
    debts = parseAgingRows(outcome.rows);
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
  const match = matchDebtsToSuppliers(debts, suppliers);
  try {
    await store.replaceCompanyDebts(company.id, match.matched, now());
  } catch (e) {
    console.error(JSON.stringify({ event: "debt_aging.save_failed", companyId: company.id, error: String(e).slice(0, 200) }));
    return fail(debtCopy.saveError);
  }
  return {
    ...ids,
    kind: "ok",
    accounts: debts.length,
    matched: match.matched.length,
    unmatched: match.unmatched,
    ambiguous: match.ambiguous,
  };
}

/** Pulls the aging report of every commission-collecting company, one at a time. */
export async function syncDebts(store: DebtSyncStore, opts: SyncOptions = {}): Promise<CompanySyncResult[]> {
  const [report, companies, suppliers] = await Promise.all([
    store.getAgingReport(),
    store.listDebtCompanies(),
    store.listSupplierCodes(),
  ]);
  const results: CompanySyncResult[] = [];
  for (const company of companies) {
    if (!report) {
      await store.markSyncFailed(company.id, debtCopy.noReportDefinition);
      results.push({ companyId: company.id, companyName: company.nameHe, kind: "failed", message: debtCopy.noReportDefinition });
      continue;
    }
    results.push(await syncCompany(company, report, suppliers, store, opts));
  }
  return results;
}
