/**
 * Which suppliers' sessions a BKMV archive write flags stale, and how a batch
 * of rebuilds shares one read of the year rows. A missed flag leaves wrong
 * money on screen, so every unclear case must flag all suppliers (undefined).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MonthlyBreakdown } from "@/lib/bkmvdata-parser";

const state = vi.hoisted(() => ({
  /** What each select returns, by table. */
  rows: new Map<unknown, unknown[]>(),
  selects: [] as Array<{ table: unknown; fields: string[] }>,
  flag: vi.fn(async () => 1),
  rebuild: vi.fn(),
}));

vi.mock("@/db", () => {
  const select = (fields?: Record<string, unknown>) => ({
    from: (table: unknown) => {
      state.selects.push({ table, fields: Object.keys(fields ?? {}) });
      const query = Object.assign(Promise.resolve(state.rows.get(table) ?? []), {
        where: () => query,
        orderBy: () => query,
        limit: () => query,
        groupBy: () => query,
        for: () => query,
      });
      return query;
    },
  });
  const write = () => {
    const query = Object.assign(Promise.resolve([{}]), {
      set: () => query,
      values: () => query,
      where: () => query,
      returning: () => query,
    });
    return query;
  };
  const database = { select, update: write, insert: write, delete: write, transaction: (fn: (tx: unknown) => unknown) => fn(database) };
  return { database };
});
vi.mock("@/data-access/reconciliation-v2", () => ({
  markFranchiseeSessionsStale: state.flag,
  rebuildReconciliationSession: state.rebuild,
}));

import { franchiseeBkmvYear, reconciliationSession, uploadedFile } from "@/db/schema";
import { rebuildBkmvArchiveMonths } from "@/data-access/bkmv-archive-ownership";
import {
  getAllFranchiseeAmountsFromYearTable,
  getYearRowsForPeriod,
  upsertFromFullBreakdown,
  type YearRowsCache,
} from "@/data-access/franchisee-bkmv-year";
import { autoRebuildStaleSessions } from "@/data-access/reconciliation-auto-rebuild";

const e = (supplierName: string, amount: number, supplierId: string | null) => ({
  supplierId,
  supplierName,
  amount,
  transactionCount: 1,
});
const stored: MonthlyBreakdown = {
  "2026-01": [e("מקאטי", 100, "a"), e("גרינטי", 50, "b"), e("זר", 7, null)],
  "2026-02": [e("מקאטי", 200, "a")],
};
const edited: MonthlyBreakdown = {
  ...stored,
  "2026-01": [e("מקאטי", 100, "c"), e("גרינטי", 50, "b"), e("זר", 7, null)],
};

const archive = (latestSourceFileId: string | null, monthlyBreakdown: MonthlyBreakdown | null = stored) =>
  state.rows.set(franchiseeBkmvYear, [
    { id: "y1", franchiseeId: "f1", year: 2026, monthlyBreakdown, latestSourceFileId, sourceFileIds: [] },
  ]);

beforeEach(() => {
  state.rows.clear();
  state.selects.length = 0;
  state.flag.mockClear();
  state.rebuild.mockReset();
  archive("file-1");
});

describe("upsertFromFullBreakdown — which suppliers are flagged", () => {
  const flagged = () => state.flag.mock.calls.map((c) => (c as unknown[])[3]);

  it("re-matching a name in the archive's own file flags the two suppliers involved", async () => {
    await upsertFromFullBreakdown("f1", edited, null, "file-1");
    expect(state.flag).toHaveBeenCalledWith("f1", "2026-01-01", "2026-01-31", expect.anything());
    expect((flagged()[0] as string[]).sort()).toEqual(["a", "c"]);
  });

  it("flags nobody when only float noise differs", async () => {
    const noisy = { ...stored, "2026-02": [e("מקאטי", 200.00000000001, "a")] };
    await upsertFromFullBreakdown("f1", noisy, null, "file-1");
    expect(state.flag).not.toHaveBeenCalled();
  });

  it.each([
    ["another file is the source (every row's BKMV link changes)", () => archive("file-0"), edited, "file-1"],
    ["the archive has no source file", () => archive(null), edited, null],
    ["the old breakdown is missing", () => archive("file-1", null), edited, "file-1"],
    ["the year was never archived", () => state.rows.set(franchiseeBkmvYear, []), edited, "file-1"],
    ["a month is new", () => {}, { ...stored, "2026-03": [e("מקאטי", 1, "a")] }, "file-1"],
    ["an unlinked name resolves to a supplier", () => {}, { "2026-01": [...stored["2026-01"].slice(0, 2), e("זר", 7, "z")] }, "file-1"],
    ["an unlinked amount changed", () => {}, { "2026-01": [...stored["2026-01"].slice(0, 2), e("זר", 8, null)] }, "file-1"],
  ] as Array<[string, () => void, MonthlyBreakdown, string | null]>)("flags all suppliers when %s", async (_, arrange, incoming, source) => {
    arrange();
    await upsertFromFullBreakdown("f1", incoming, null, source);
    expect(flagged()).toEqual([undefined]);
  });

  it("flags all suppliers when a full replacement drops a month", async () => {
    await upsertFromFullBreakdown("f1", { "2026-01": edited["2026-01"] }, null, "file-1", { forceOverwrite: true });
    expect(flagged()).toEqual([undefined]);
  });

  it("flags all suppliers when a newer file keeps one of the file's months", async () => {
    const old = new Date(2026, 3, 1);
    state.rows.set(uploadedFile, [
      { id: "file-2", status: "approved", createdAt: old, monthTxns: { "2026-02": 50 } },
    ]);
    await upsertFromFullBreakdown("f1", edited, null, "file-1");
    expect(flagged()).toEqual([undefined]);
  });

  it("flags all suppliers when a rejected file hands its months back", async () => {
    state.rows.set(uploadedFile, [
      { id: "file-0", createdAt: new Date(2026, 1, 1), monthlyBreakdown: edited, supplierMatches: [] },
    ]);
    await rebuildBkmvArchiveMonths("f1", ["2026-01"]);
    expect(flagged()).toEqual([undefined]);
  });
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
