import type { AgingDebt } from "./parse-aging";

export interface SupplierCode {
  id: string;
  hashavshevetCode: string | null;
}

export interface MatchedDebt extends AgingDebt {
  supplierId: string;
}

export interface DebtMatch {
  matched: MatchedDebt[];
  /** Account keys in the report that no supplier card points to. */
  unmatched: string[];
  /** Account keys that more than one supplier card claims — skipped rather than counted twice. */
  ambiguous: string[];
}

/** An aging account belongs to the supplier whose card carries that Hashavshevet account key. */
export function matchDebtsToSuppliers(debts: readonly AgingDebt[], suppliers: readonly SupplierCode[]): DebtMatch {
  const owners = new Map<string, string[]>();
  for (const s of suppliers) {
    const code = s.hashavshevetCode?.trim();
    if (!code) continue;
    owners.set(code, [...(owners.get(code) ?? []), s.id]);
  }
  const result: DebtMatch = { matched: [], unmatched: [], ambiguous: [] };
  for (const debt of debts) {
    const ids = owners.get(debt.accountKey) ?? [];
    if (ids.length === 0) result.unmatched.push(debt.accountKey);
    else if (ids.length > 1) result.ambiguous.push(debt.accountKey);
    else result.matched.push({ ...debt, supplierId: ids[0] });
  }
  return result;
}
