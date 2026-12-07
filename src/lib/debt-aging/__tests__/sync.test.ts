import { describe, expect, it, vi } from "vitest";

import type { MatchedDebt } from "@/lib/debt-aging/match";
import { agingOverrides, syncDebts, type DebtSyncStore } from "@/lib/debt-aging/sync";
import type { ReportOutcome } from "@/lib/hconnect-reports";

const report = { encryptReportData: "enc", paramsData: [] };
const companies = [
  { id: "c-34", fileName: "smminna", nameHe: "מינה טומאי", debtSortCode: 102 },
  { id: "c-40", fileName: "fv", nameHe: "פט ויני", debtSortCode: 102 },
];
const agingRow = (account: string, open: number) => ({
  " חשבון": account,
  תאריך: "2026-09-01T00:00:00.000Z",
  "סכום פתוח": open,
  "אסמ-1": 11809,
});

function fakeStore(over: Partial<DebtSyncStore> = {}) {
  const saved: Record<string, readonly MatchedDebt[]> = {};
  const failed: Record<string, string> = {};
  const store: DebtSyncStore = {
    getAgingReport: async () => report,
    listDebtCompanies: async () => companies,
    listSupplierCodes: async () => [{ id: "s-avr", hashavshevetCode: "אברהמי" }],
    replaceCompanyDebts: async (id, debts) => {
      saved[id] = debts;
    },
    markSyncFailed: async (id, message) => {
      failed[id] = message;
    },
    ...over,
  };
  return { store, saved, failed };
}

describe("agingOverrides", () => {
  it("filters to the supplier sort code and reaches back past the report's 2026 default", () => {
    expect(agingOverrides(102)).toEqual({
      __MUSTACH_P0__: "102",
      __MUSTACH_P1__: "102",
      __MUSTACH_P4__: "01/01/2015",
      __MUSTACH_P6__: "01/01/2015",
    });
  });
});

describe("syncDebts", () => {
  it("saves matched debts per company and reports what did not match", async () => {
    const { store, saved, failed } = fakeStore();
    const run = vi.fn(
      async (company: string): Promise<ReportOutcome> =>
        company === "smminna"
          ? { kind: "ok", rows: [agingRow("אברהמי", -28208), agingRow("זר", -5)] }
          : { kind: "no_permission" }
    );
    const results = await syncDebts(store, { run });

    expect(run).toHaveBeenCalledTimes(2);
    expect(saved["c-34"]).toEqual([
      { accountKey: "אברהמי", openAmount: 28208, oldestOpenDate: "2026-09-01", oldestReference: "11809", supplierId: "s-avr" },
    ]);
    expect(results[0]).toMatchObject({ kind: "ok", accounts: 2, matched: 1, unmatched: ["זר"] });
    expect(results[1]).toMatchObject({ kind: "failed", message: expect.stringContaining("reports") });
    expect(failed["c-40"]).toContain("reports");
    expect(saved["c-40"]).toBeUndefined();
  });

  it("keeps the old snapshot when the report shape changed", async () => {
    const { store, saved, failed } = fakeStore({ listDebtCompanies: async () => [companies[0]] });
    const run = async (): Promise<ReportOutcome> => ({ kind: "ok", rows: [{ unexpected: true }] });
    const [result] = await syncDebts(store, { run });
    expect(result.kind).toBe("failed");
    expect(failed["c-34"]).toMatch(/גיול/);
    expect(saved).toEqual({});
  });

  it("fails every company when the report definition was never loaded", async () => {
    const { store, failed } = fakeStore({ getAgingReport: async () => null });
    const run = vi.fn();
    const results = await syncDebts(store, { run });
    expect(run).not.toHaveBeenCalled();
    expect(results.every((r) => r.kind === "failed")).toBe(true);
    expect(Object.keys(failed)).toEqual(["c-34", "c-40"]);
  });
});
