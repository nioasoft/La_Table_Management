/** How a batch of session rebuilds shares one read of the BKMV year rows, and when it reads them again. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  /** What each select returns, by table. */
  rows: new Map<unknown, unknown[]>(),
  selects: [] as Array<{ table: unknown; fields: string[] }>,
  rebuild: vi.fn(),
}));

vi.mock("@/db", () => ({
  database: {
    select: (fields?: Record<string, unknown>) => ({
      from: (table: unknown) => {
        state.selects.push({ table, fields: Object.keys(fields ?? {}) });
        const query = Object.assign(Promise.resolve(state.rows.get(table) ?? []), {
          where: () => query,
          orderBy: () => query,
          groupBy: () => query,
        });
        return query;
      },
    }),
  },
}));
vi.mock("@/data-access/reconciliation-v2", () => ({ rebuildReconciliationSession: state.rebuild }));

import { franchiseeBkmvYear, reconciliationSession } from "@/db/schema";
import {
  getAllFranchiseeAmountsFromYearTable,
  getYearRowsForPeriod,
  type YearRowsCache,
} from "@/data-access/franchisee-bkmv-year";
import { autoRebuildStaleSessions } from "@/data-access/reconciliation-auto-rebuild";

const a = (amount: number) => ({ supplierId: "a", supplierName: "מקאטי", amount, transactionCount: 1 });

beforeEach(() => {
  state.rows.clear();
  state.selects.length = 0;
  state.rebuild.mockReset();
  state.rows.set(franchiseeBkmvYear, [
    { franchiseeId: "f1", monthlyBreakdown: { "2026-01": [a(100)], "2026-02": [a(200)] }, latestSourceFileId: "file-1" },
  ]);
});

describe("year rows shared by a batch", () => {
  const Q1 = ["2026-01-01", "2026-03-31"] as const;
  const yearReads = () => state.selects.filter((s) => s.table === franchiseeBkmvYear);

  it("gives the same amounts as a direct read, from one query without supplier_matches", async () => {
    const cache: YearRowsCache = new Map();
    const direct = await getAllFranchiseeAmountsFromYearTable("a", ...Q1);
    expect(direct).toEqual(new Map([["f1", { amount: 300, fileId: "file-1" }]]));
    state.selects.length = 0;

    expect(await getAllFranchiseeAmountsFromYearTable("a", ...Q1, cache)).toEqual(direct);
    await getAllFranchiseeAmountsFromYearTable("b", ...Q1, cache);
    expect(yearReads()).toHaveLength(1);
    expect(yearReads()[0].fields).not.toContain("supplierMatches");

    await getAllFranchiseeAmountsFromYearTable("a", "2025-10-01", "2026-03-31", cache);
    expect(yearReads()).toHaveLength(2);
  });

  it("keeps the time of the original read", async () => {
    const cache: YearRowsCache = new Map();
    const first = await getYearRowsForPeriod(...Q1, cache);
    await new Promise((r) => setTimeout(r, 5));
    expect((await getYearRowsForPeriod(...Q1, cache)).readAt).toBe(first.readAt);
  });
});

describe("autoRebuildStaleSessions — when shared rows are dropped", () => {
  const cachesOf = () => state.rebuild.mock.calls.map((c) => c[2]);
  beforeEach(() => {
    state.rows.set(
      reconciliationSession,
      ["s1", "s2", "s3"].map((id) => ({ id, status: "in_progress", fileApprovedAt: null, fileRejectionReason: null }))
    );
  });

  it("shares one cache across the batch", async () => {
    state.rebuild.mockImplementation(async (id: string) => ({ id: `${id}'`, staleAt: null }));
    const report = await autoRebuildStaleSessions("all", "u");
    expect(report.rebuilt).toHaveLength(3);
    expect(new Set(cachesOf()).size).toBe(1);
  });

  it("reads afresh after a change landed mid-batch", async () => {
    state.rebuild
      .mockResolvedValueOnce({ id: "s1'", staleAt: new Date() })
      .mockImplementation(async (id: string) => ({ id: `${id}'`, staleAt: null }));
    await autoRebuildStaleSessions("all", "u");
    const [first, retry, ...rest] = cachesOf();
    expect(state.rebuild.mock.calls[1][0]).toBe("s1'");
    expect(retry).not.toBe(first);
    expect(rest).toEqual([retry, retry]);
    expect(rest[0]).toBe(retry);
  });

  it("reads afresh after a failure, and keeps going", async () => {
    state.rebuild
      .mockRejectedValueOnce(new Error("boom"))
      .mockImplementation(async (id: string) => ({ id: `${id}'`, staleAt: null }));
    const report = await autoRebuildStaleSessions("all", "u");
    expect(report.failed).toEqual([{ id: "s1", error: "boom" }]);
    expect(report.rebuilt).toHaveLength(2);
    expect(cachesOf()[1]).not.toBe(cachesOf()[0]);
  });
});
