/**
 * A rebuild that uses a batch's shared year rows must date its data from when
 * THEY were read: a change that landed between that read and this rebuild isn't
 * in them, so the new run has to stay stale (and be rebuilt again).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rows: new Map<unknown, unknown[]>() }));

vi.mock("@/db", () => {
  const chain = (rows: unknown[]) => {
    const query = Object.assign(Promise.resolve(rows), {
      where: () => query,
      orderBy: () => query,
      limit: () => query,
      values: () => query,
      returning: () => query,
    });
    return query;
  };
  const byTable = (table: unknown) => chain(state.rows.get(table) ?? []);
  const database = {
    select: () => ({ from: byTable }),
    insert: () => chain([{ id: "new", staleAt: null }]),
    // Only the archiving update's RETURNING is read: the source's stale_at.
    update: (table: unknown) => ({ set: () => byTable(table) }),
    transaction: (fn: (tx: unknown) => unknown) => fn(database),
  };
  return { database };
});
vi.mock("@/data-access/vatRates", () => ({ getVatRateForDate: async () => 0.18, DEFAULT_VAT_RATE: 0.18 }));
vi.mock("@/data-access/reconciliation-run-slot", () => ({ reserveRunNumber: async () => 2 }));

import { franchiseeBkmvYear, reconciliationSession, supplier, supplierBrand, supplierFileUpload } from "@/db/schema";
import type { YearRowsCache } from "@/data-access/franchisee-bkmv-year";
import { rebuildReconciliationSession } from "@/data-access/reconciliation-v2";

const MINUTE = 60_000;
const ago = (ms: number) => new Date(Date.now() - ms);
const sharedRows = (readAt: Date): YearRowsCache => new Map([["2026-2026", { readAt, rows: [] }]]);
const changedAt = (staleAt: Date) =>
  state.rows.set(reconciliationSession, [
    { id: "s1", supplierId: "a", supplierFileId: "sf", periodStartDate: "2026-01-01", periodEndDate: "2026-03-31", archivedAt: null, staleAt },
  ]);

beforeEach(() => {
  state.rows.clear();
  state.rows.set(supplier, [{ id: "a", name: "ספק", code: "A", vatExempt: false, fileMapping: null }]);
  state.rows.set(supplierBrand, [{ brandId: "b" }]);
  state.rows.set(supplierFileUpload, [
    { id: "sf", originalFileName: "a.xlsx", processingResult: { franchiseeMatches: [] }, periodStartDate: "2026-01-01", periodEndDate: "2026-03-31", createdAt: ago(0) },
  ]);
  state.rows.set(franchiseeBkmvYear, []);
});

describe("rebuildReconciliationSession with shared year rows", () => {
  const staleAfterRebuild = async (cache?: YearRowsCache) =>
    (await rebuildReconciliationSession("s1", "u", cache))?.staleAt ?? null;

  it("stays stale when the change came after the shared read", async () => {
    const change = ago(1 * MINUTE);
    changedAt(change);
    expect(await staleAfterRebuild(sharedRows(ago(2 * MINUTE)))).toEqual(change);
  });

  it("is fresh when the shared read came after the change", async () => {
    changedAt(ago(2 * MINUTE));
    expect(await staleAfterRebuild(sharedRows(ago(1 * MINUTE)))).toBeNull();
  });

  it("is fresh when it reads the rows itself, with or without a cache to fill", async () => {
    changedAt(ago(1 * MINUTE));
    expect(await staleAfterRebuild()).toBeNull();
    expect(await staleAfterRebuild(new Map())).toBeNull();
  });
});
