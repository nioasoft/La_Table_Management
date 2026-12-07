import type { DebtCompanyStatus, DebtOverviewData } from "@/data-access/debt-aging";

import { planSupplier, type SupplierPlan } from "./reminders";
import type { IsWorkday } from "./schedule";

export interface CompanyOverview extends DebtCompanyStatus {
  totalOwed: number;
  suppliersOwing: number;
}

export interface DebtOverview {
  today: string;
  companies: CompanyOverview[];
  plans: SupplierPlan[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Plans every supplier for `today`; companies carry their raw totals, whether reminders are on or not. */
export function buildDebtOverview(data: DebtOverviewData, today: string, isWorkday: IsWorkday): DebtOverview {
  const companies = data.companies.map((c) => {
    const owed = data.suppliers.flatMap((s) => s.lines).filter((l) => l.companyId === c.id && l.openAmount > 0);
    return {
      ...c,
      totalOwed: round2(owed.reduce((sum, l) => sum + l.openAmount, 0)),
      suppliersOwing: owed.length,
    };
  });
  const plans = data.suppliers
    .map((s) => planSupplier(s, today, isWorkday))
    .filter((p): p is SupplierPlan => p !== null)
    .sort((a, b) => b.totalOwed - a.totalOwed);
  return { today, companies, plans };
}
