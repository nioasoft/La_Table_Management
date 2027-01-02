import { beforeEach, describe, expect, it, vi } from "vitest";
import { commission, crossReference } from "@/db/schema";

type Row = Record<string, unknown> & {
  sourceId: string;
  targetId: string;
  createdAt: Date;
  metadata: Record<string, unknown>;
};

const db = vi.hoisted(() => ({
  commissions: [] as Record<string, unknown>[],
  saved: [] as Row[],
  /** Row count of every INSERT sent. */
  inserts: [] as number[],
  /** Called before each INSERT; may throw or change the table, like another user would. */
  beforeInsert: undefined as ((rows: Row[]) => void) | undefined,
}));

const pair = (r: { sourceId: string; targetId: string }) => `${r.sourceId}-${r.targetId}`;
// Drizzle hides the Postgres error, with its code, in `cause`.
const pgError = (code: string) => Object.assign(new Error("Failed query"), { cause: { code } });

// A table with the real unique rule: one amount comparison per supplier and franchisee.
vi.mock("@/db", () => ({
  database: {
    select: () => ({
      from: (table: unknown) => {
        const query = {
          leftJoin: () => query,
          where: () => {
            const rows =
              table === commission ? db.commissions : table === crossReference ? [...db.saved] : [];
            return Object.assign(Promise.resolve(rows), { limit: async () => rows });
          },
        };
        return query;
      },
    }),
    insert: () => ({
      values: (values: Row | Row[]) => ({
        returning: async () => {
          const rows = Array.isArray(values) ? values : [values];
          db.inserts.push(rows.length);
          db.beforeInsert?.(rows);
          const taken = new Set(db.saved.map(pair));
          for (const row of rows) {
            if (taken.has(pair(row))) throw pgError("23505");
            taken.add(pair(row));
          }
          db.saved.push(...rows);
          return rows;
        },
      }),
    }),
  },
}));

import { performBulkComparison } from "../crossReferences";

const comm = (i: number, grossAmount: string | null = "100.00", franchiseeId = `f${i}`) => ({
  id: `c${i}`,
  supplierId: "s1",
  franchiseeId,
  grossAmount,
  supplierName: "ספק",
  franchiseeName: `מסעדה ${i}`,
});
const run = (start = "2026-12-01", end = "2026-12-31") => performBulkComparison(start, end, 10, "u1");
const savedFranchisees = () => db.saved.map((r) => r.targetId);

beforeEach(() => {
  db.commissions = [];
  db.saved = [];
  db.inserts = [];
  db.beforeInsert = undefined;
});

describe("performBulkComparison", () => {
  it("saves every comparison of the month in one statement, with the amounts and statuses of each", async () => {
    db.commissions = [comm(1, "1234.5"), comm(2, "10"), comm(3, null)];

    const result = await run();

    expect(db.inserts).toEqual([3]);
    expect(result).toMatchObject({ created: 3, matched: 2, discrepancies: 1 });
    expect(result.crossReferences).toHaveLength(3);
    expect(db.saved[0]).toMatchObject({
      sourceType: "supplier",
      sourceId: "s1",
      targetType: "franchisee",
      targetId: "f1",
      referenceType: "amount_comparison",
      referenceCode: "s1-f1-2026-12-01",
      description: "Amount comparison for period 2026-12-01 to 2026-12-31",
      isActive: true,
      createdBy: "u1",
      metadata: {
        supplierAmount: "1234.50",
        franchiseeAmount: "0.00",
        difference: "1234.50",
        differencePercentage: 100,
        matchStatus: "discrepancy",
        threshold: 10,
        autoMatched: false,
        manualReview: true,
        supplierName: "ספק",
        franchiseeName: "מסעדה 1",
        periodStartDate: "2026-12-01",
        periodEndDate: "2026-12-31",
        commissionIds: ["c1"],
      },
    });
    // The screen sorts by creation time, so no two rows may share one.
    const times = db.saved.map((r) => r.createdAt.getTime());
    expect(times).toEqual([times[0], times[0] + 1, times[0] + 2]);
  });

  it("adds nothing on a second run", async () => {
    db.commissions = [comm(1), comm(2)];
    await run();
    db.inserts = [];

    expect(await run()).toMatchObject({ created: 0, crossReferences: [] });
    expect(db.inserts).toEqual([]);
  });

  it("splits a big month so a statement stays under the parameter limit", async () => {
    db.commissions = Array.from({ length: 2500 }, (_, i) => comm(i));

    expect((await run()).created).toBe(2500);
    expect(db.inserts).toEqual([1000, 1000, 500]);
  });

  it("keeps the rows before a pair that another month already holds, then fails", async () => {
    db.commissions = [comm(3)];
    await run("2026-11-01", "2026-11-30");

    db.commissions = [comm(1), comm(2), comm(3), comm(4)];
    await expect(run()).rejects.toThrow("Failed query");

    expect(savedFranchisees()).toEqual(["f3", "f1", "f2"]);
    expect(db.saved[0].metadata.periodStartDate).toBe("2026-11-01");
  });

  it("fails on a pair with two commissions, and the next run finishes the month", async () => {
    db.commissions = [comm(1), comm(2), comm(3, "50", "f1"), comm(4)];

    await expect(run()).rejects.toThrow("Failed query");
    expect(savedFranchisees()).toEqual(["f1", "f2"]);

    await run();
    expect(savedFranchisees()).toEqual(["f1", "f2", "f4"]);
    expect(db.saved[0].metadata.commissionIds).toEqual(["c1"]);
  });

  it("saves no duplicate when someone else runs the same month in between", async () => {
    db.commissions = [comm(1), comm(2)];
    db.beforeInsert = (rows) => {
      db.beforeInsert = undefined;
      db.saved.push(...rows);
    };

    await expect(run()).rejects.toThrow("Failed query");
    expect(savedFranchisees()).toEqual(["f1", "f2"]);
  });

  it("goes row by row after a deadlock and still saves everything", async () => {
    db.commissions = [comm(1), comm(2)];
    db.beforeInsert = () => {
      db.beforeInsert = undefined;
      throw pgError("40P01");
    };

    expect((await run()).created).toBe(2);
    expect(savedFranchisees()).toEqual(["f1", "f2"]);
  });

  it("stops on a lost connection, and the next run adds only what is missing", async () => {
    db.commissions = Array.from({ length: 1500 }, (_, i) => comm(i));
    db.beforeInsert = (rows) => {
      if (rows.length === 500) throw new Error("Connection terminated unexpectedly");
    };
    await expect(run()).rejects.toThrow("Connection terminated");
    expect(db.inserts).toEqual([1000, 500]);
    expect(db.saved).toHaveLength(1000);

    db.beforeInsert = undefined;
    expect((await run()).created).toBe(500);
    expect(new Set(savedFranchisees()).size).toBe(1500);
  });
});
