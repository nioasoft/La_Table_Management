import {
  getReportSettings,
  listAccountSettings,
  listAgingCompanies,
  listBalances,
  listClientCards,
  loadReminderHistory,
  type ReportSettings,
} from "@/data-access/agings";
import { validAddresses } from "@/lib/debt-aging/contact";
import { israelToday, type IsWorkday } from "@/lib/debt-aging/schedule";

import { accountId, buildParties, planCustomer, type CustomerPlan } from "./customers";
import { buildPairs, guessCounterCompany, type CompanyPair, type MappedAccount } from "./intercompany";
import { classifySuppliers, supplierCutoff, type SupplierRow } from "./suppliers";
import { round2, type AgingBalance, type AgingCompany, type AgingReportKind } from "./types";

/** What each screen shows. The emails are built from the same objects. */

export interface CompanyTotals extends AgingCompany {
  /** Customers: owed to the company. Suppliers: owed by it. Intercompany: the net. */
  total: number;
}

export interface EffectiveReportSettings extends Omit<ReportSettings, "reportTo" | "reportCc"> {
  to: string[];
  cc: string[];
}

export interface CustomersOverview {
  today: string;
  companies: CompanyTotals[];
  plans: CustomerPlan[];
  /** For linking an account to a card. */
  clients: Array<{ id: string; name: string }>;
}

export interface SuppliersOverview {
  today: string;
  cutoff: string;
  companies: CompanyTotals[];
  rows: SupplierRow[];
  settings: EffectiveReportSettings;
}

export interface IntercompanyOverview {
  today: string;
  companies: CompanyTotals[];
  pairs: CompanyPair[];
  accounts: MappedAccount[];
  settings: EffectiveReportSettings;
}

const syncedOn = (c: AgingCompany): string | null => (c.syncedAt ? israelToday(c.syncedAt) : null);

function withTotals(companies: readonly AgingCompany[], rows: readonly AgingBalance[], amount: (n: number) => number): CompanyTotals[] {
  return companies.map((c) => ({
    ...c,
    total: round2(rows.filter((r) => r.companyId === c.companyId).reduce((sum, r) => sum + amount(r.openAmount), 0)),
  }));
}

/**
 * Who gets a report. Nothing saved yet = the intercompany alert goes to
 * INTERCOMPANY_REPORT_TO (or to Reut while that is not set), and Reut
 * (DEBT_ESCALATION_TO) gets a copy of the suppliers' report. An empty saved
 * list means nobody.
 */
export function effectiveSettings(kind: AgingReportKind, saved: ReportSettings): EffectiveReportSettings {
  const { reportTo, reportCc, ...rest } = saved;
  const reut = validAddresses(process.env.DEBT_ESCALATION_TO);
  const intercompany = validAddresses(process.env.INTERCOMPANY_REPORT_TO);
  const list = (value: string | null, fallback: string[]) => (value === null ? fallback : [...new Set(validAddresses(value))]);
  return {
    ...rest,
    to: list(reportTo, kind === "intercompany" ? (intercompany.length > 0 ? intercompany : reut) : []),
    cc: list(reportCc, kind === "suppliers" ? reut : []),
  };
}

export async function loadCustomers(today: string, isWorkday: IsWorkday): Promise<CustomersOverview> {
  const [companies, balances, cards, settings] = await Promise.all([
    listAgingCompanies("customers"),
    listBalances("customers"),
    listClientCards(),
    listAccountSettings("customers"),
  ]);
  const byId = new Map(companies.map((c) => [c.companyId, c]));
  const rows = balances.flatMap((b) => {
    const c = byId.get(b.companyId);
    return c ? [{ ...b, companyName: c.nameHe, sendingEnabled: c.sendingEnabled, syncedOn: syncedOn(c) }] : [];
  });
  const parties = buildParties(rows, cards, settings);
  const history = await loadReminderHistory(parties.map((p) => p.partyKey));
  const plans = parties
    .map((p) => planCustomer(p, history, today, isWorkday))
    .filter((p): p is CustomerPlan => p !== null)
    .sort((a, b) => b.totalOwed - a.totalOwed);
  return {
    today,
    companies: withTotals(companies, balances, (n) => Math.max(0, n)),
    plans,
    clients: cards.map(({ id, name }) => ({ id, name })),
  };
}

/** An address typed on a company's card wins; the rest go to SUPPLIER_REPORT_TO. Not in code: the repo is public. */
export function withReportEmail<T extends AgingCompany>(companies: readonly T[]): T[] {
  const fallback = validAddresses(process.env.SUPPLIER_REPORT_TO)[0] ?? null;
  return companies.map((c) => ({ ...c, reportEmail: c.reportEmail ?? fallback }));
}

export async function loadSuppliers(today: string): Promise<SuppliersOverview> {
  const [companies, balances, saved] = await Promise.all([
    listAgingCompanies("suppliers"),
    listBalances("suppliers"),
    getReportSettings("suppliers"),
  ]);
  const cutoff = supplierCutoff(today, saved.supplierRule, saved.supplierPaymentDay);
  return {
    today,
    cutoff,
    companies: withReportEmail(withTotals(companies, balances, (n) => Math.max(0, -n))),
    rows: classifySuppliers(balances, cutoff),
    settings: effectiveSettings("suppliers", saved),
  };
}

export async function loadIntercompany(today: string): Promise<IntercompanyOverview> {
  const [companies, balances, accountSettings, saved] = await Promise.all([
    listAgingCompanies("intercompany"),
    listBalances("intercompany"),
    listAccountSettings("intercompany"),
    getReportSettings("intercompany"),
  ]);
  const nameOf = new Map(companies.map((c) => [c.companyId, c.nameHe]));
  const chosen = new Map(accountSettings.map((s) => [accountId(s.companyId, s.accountKey), s.counterCompanyId]));
  const accounts: MappedAccount[] = balances.map((b) => {
    const byOffice = chosen.get(accountId(b.companyId, b.accountKey)) ?? null;
    return {
      ...b,
      companyName: nameOf.get(b.companyId) ?? "",
      counterCompanyId: byOffice ?? guessCounterCompany(b, companies),
      guessed: byOffice === null,
    };
  });
  const syncedToday = new Set(companies.filter((c) => syncedOn(c) === today).map((c) => c.companyId));
  return {
    today,
    companies: withTotals(companies, balances, (n) => n),
    pairs: buildPairs(accounts, companies, syncedToday, today),
    accounts: accounts.sort((a, b) => Number(!!a.counterCompanyId) - Number(!!b.counterCompanyId) || Math.abs(b.openAmount) - Math.abs(a.openAmount)),
    settings: effectiveSettings("intercompany", saved),
  };
}
