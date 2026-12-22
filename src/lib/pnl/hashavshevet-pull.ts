import { reportParam, runReport, toReportDate, type ReportDefinition } from "@/lib/hconnect-reports";

import { pnlCopy } from "./copy";
import { parseLedgerRows, parseTrialBalanceRows, type BalanceAccount, type LedgerMovement } from "./parse-reports";

/** P&L accounts are sort codes 700–999 in every franchisee company. */
const FIRST_SORT_CODE = "700";
const LAST_SORT_CODE = "999";
/** The end of Hashavshevet's account-key range: past every Hebrew key. */
const LAST_KEY = "ת".repeat(15);

/** Both reports filter by value date; the document date (default end: 2021) is opened all the way. */
export function balanceOverrides(from: string, to: string): Record<string, string> {
  return {
    [reportParam(0)]: FIRST_SORT_CODE,
    [reportParam(1)]: LAST_SORT_CODE,
    [reportParam(4)]: "01/01/1970",
    [reportParam(5)]: "12/31/2194",
    [reportParam(6)]: toReportDate(from),
    [reportParam(7)]: toReportDate(to),
  };
}

export function ledgerOverrides(from: string, to: string): Record<string, string> {
  return { ...balanceOverrides(from, to), [reportParam(9)]: LAST_KEY };
}

export const sumShekels = (amounts: readonly number[]): number =>
  amounts.reduce((cents, a) => cents + Math.round(a * 100), 0) / 100;

export interface BalanceGap {
  accountKey: string;
  ledger: number;
  balance: number;
}

/**
 * The completeness check: every account's movements must add up to its balance.
 * Closing entries count here. The balance omits accounts at zero, so an
 * account it does not list must net to zero in the ledger.
 */
export function findBalanceGaps(movements: readonly LedgerMovement[], balances: readonly BalanceAccount[]): BalanceGap[] {
  const amounts = new Map<string, number[]>();
  for (const m of movements) amounts.set(m.accountKey, [...(amounts.get(m.accountKey) ?? []), m.amount]);
  const balanceOf = new Map(balances.map((b) => [b.accountKey, b.balance]));
  return [...new Set([...amounts.keys(), ...balanceOf.keys()])].flatMap((accountKey) => {
    const ledger = sumShekels(amounts.get(accountKey) ?? []);
    const balance = balanceOf.get(accountKey) ?? 0;
    return Math.abs(ledger - balance) < 0.01 ? [] : [{ accountKey, ledger, balance }];
  });
}

/** A failed pull, with a message meant for the screen. */
export class PullError extends Error {}

export interface ReportDefinitions {
  ledger: ReportDefinition;
  balance: ReportDefinition;
}

export interface YearPull {
  movements: LedgerMovement[];
  accounts: BalanceAccount[];
}

async function pullRows(
  run: typeof runReport,
  company: string,
  def: ReportDefinition,
  overrides: Record<string, string>
): Promise<unknown[]> {
  const outcome = await run(company, def, overrides);
  if (outcome.kind === "ok") return outcome.rows;
  throw new PullError(outcome.kind === "no_permission" ? pnlCopy.noPermission : pnlCopy.reportError(outcome.message));
}

function parseOrFail<T>(parse: () => T): T {
  try {
    return parse();
  } catch (e) {
    throw new PullError(e instanceof Error ? e.message : String(e));
  }
}

/**
 * One company-year: balance, ledger and the completeness check. A closed
 * year's accounts are at zero, so its balance hides their sort codes; the
 * balance up to 30/12, before the closing entry, brings them back.
 */
export async function pullYear(
  run: typeof runReport,
  company: string,
  defs: ReportDefinitions,
  year: number
): Promise<YearPull> {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const balanceRows = await pullRows(run, company, defs.balance, balanceOverrides(first, last));
  const ledgerRows = await pullRows(run, company, defs.ledger, ledgerOverrides(first, last));
  const balances = parseOrFail(() => parseTrialBalanceRows(balanceRows));
  const movements = parseOrFail(() => parseLedgerRows(ledgerRows));

  const gaps = findBalanceGaps(movements, balances);
  if (gaps.length > 0) throw new PullError(pnlCopy.incompleteLedger(year, gaps.map((g) => g.accountKey)));
  if (!movements.some((m) => m.isYearClosing)) return { movements, accounts: balances };

  const beforeClosing = await pullRows(run, company, defs.balance, balanceOverrides(first, `${year}-12-30`));
  return { movements, accounts: [...balances, ...parseOrFail(() => parseTrialBalanceRows(beforeClosing))] };
}
