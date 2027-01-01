/**
 * Which suppliers' sessions a BKMV archive write flags stale, and how a batch
 * of rebuilds shares one read of the year rows. A missed flag leaves wrong
 * money on screen, so every unclear case must flag all suppliers (undefined).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getAmountForPeriod,
  trustedSupplierId,
  withTrustedSupplierIds,
  type FileSupplierData,
  type MonthlyBreakdown,
} from "@/lib/bkmvdata-parser";

const state = vi.hoisted(() => ({
  /** What each select returns, by table. */
  rows: new Map<unknown, unknown[]>(),
  /** The year breakdown last written. */
  written: undefined as unknown,
  selects: [] as Array<{ table: unknown; fields: string[] }>,
  flag: vi.fn(async () => 1),
  rebuild: vi.fn(),
}));

vi.mock("@/db", () => {
  const rowsOf = (table: unknown, fields?: Record<string, unknown>) => {
    const rows = state.rows.get(table) ?? [];
    // A file's own status and the other files' months are two reads of one table.
    const wanted = fields && "monthTxns" in fields ? "monthTxns" : fields && "status" in fields ? "status" : null;
    return wanted ? rows.filter((r) => wanted in (r as object)) : rows;
  };
  const select = (fields?: Record<string, unknown>) => ({
    from: (table: unknown) => {
      state.selects.push({ table, fields: Object.keys(fields ?? {}) });
      const query = Object.assign(Promise.resolve(rowsOf(table, fields)), {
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
      set: (values: { monthlyBreakdown?: { queryChunks: unknown[] } }) => {
        const json = values.monthlyBreakdown?.queryChunks.find((c) => typeof c === "string" && c.startsWith("{"));
        if (json) state.written = JSON.parse(json as string);
        return query;
      },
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
/** "מקאטי" moved from a to c. */
const edited: MonthlyBreakdown = {
  "2026-01": [e("מקאטי", 100, "c"), e("גרינטי", 50, "b"), e("זר", 7, null)],
  "2026-02": [e("מקאטי", 200, "c")],
};

/** A file whose matches agree with its breakdown, as every current writer leaves it. */
const fileOf = (monthlyBreakdown: MonthlyBreakdown): FileSupplierData => {
  const names = new Map(Object.values(monthlyBreakdown).flat().map((x) => [x.supplierName, x]));
  return {
    monthlyBreakdown,
    supplierMatches: [...names.values()].map((x) => ({
      bkmvName: x.supplierName,
      amount: x.amount,
      matchedSupplierId: x.supplierId,
      confidence: x.supplierId ? 1 : 0,
      matchType: x.supplierId ? "manual" : "no_match",
    })),
  };
};
/** What the review screen does: save the edited file and pass both versions. */
const review = (before: FileSupplierData, after: FileSupplierData, source: string | null = "file-1", opts = {}) =>
  upsertFromFullBreakdown("f1", after.monthlyBreakdown, null, source, { ...opts, edit: { before, after } });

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
    await review(fileOf(stored), fileOf(edited));
    expect(state.flag).toHaveBeenCalledWith("f1", "2026-01-01", "2026-02-28", expect.anything());
    expect((flagged()[0] as string[]).sort()).toEqual(["a", "c"]);
  });

  it("linking an unmatched name flags only its new supplier", async () => {
    const linked = { ...stored, "2026-01": [...stored["2026-01"].slice(0, 2), e("זר", 7, "z")] };
    await review(fileOf(stored), fileOf(linked));
    expect(flagged()).toEqual([["z"]]);
  });

  it("flags all suppliers when the caller doesn't say what the file held before", async () => {
    await upsertFromFullBreakdown("f1", edited, null, "file-1");
    expect(flagged()).toEqual([undefined]);
  });

  it("flags all suppliers when the edit it was given isn't the breakdown it archives", async () => {
    const edit = { before: fileOf(stored), after: fileOf(stored) };
    await upsertFromFullBreakdown("f1", edited, null, "file-1", { edit });
    expect(flagged()).toEqual([undefined]);
  });

  it("also flags a supplier that changed only in the file, not in the archive", async () => {
    // The archive has nothing for a, so a's session reads its amount from the file.
    archive("file-1", { "2026-01": [e("מקאטי", 100, null), e("גרינטי", 50, "b"), e("זר", 7, null)], "2026-02": [] });
    await review(fileOf(stored), fileOf(edited));
    expect((flagged()[0] as string[]).sort()).toEqual(["a", "c"]);
  });

  it.each([
    ["another file is the source (every row's BKMV link changes)", () => archive("file-0"), edited, "file-1"],
    ["the archive has no source file", () => archive(null), edited, null],
    ["the old breakdown is missing", () => archive("file-1", null), edited, "file-1"],
    ["the year was never archived", () => state.rows.set(franchiseeBkmvYear, []), edited, "file-1"],
    ["a month is new", () => {}, { ...stored, "2026-03": [e("מקאטי", 1, "a")] }, "file-1"],
  ] as Array<[string, () => void, MonthlyBreakdown, string | null]>)("flags all suppliers when %s", async (_, arrange, incoming, source) => {
    arrange();
    await review(fileOf(stored), fileOf(incoming), source);
    expect(flagged()).toEqual([undefined]);
  });

  it("flags all suppliers when a full replacement drops a month", async () => {
    await review(fileOf(stored), fileOf({ "2026-01": edited["2026-01"] }), "file-1", { forceOverwrite: true });
    expect(flagged()).toEqual([undefined]);
  });

  it("flags all suppliers when a newer file keeps one of the file's months", async () => {
    state.rows.set(uploadedFile, [
      { status: "approved", createdAt: new Date(2026, 1, 1) },
      { id: "file-2", createdAt: new Date(2026, 3, 1), monthTxns: { "2026-02": 50 } },
    ]);
    await review(fileOf(stored), fileOf(edited));
    expect(flagged()).toEqual([undefined]);
  });

  // ₪10,000 stayed in a's session after its match was removed: "N" is matched
  // in supplierMatches, which the session read, but unlinked in the breakdown.
  describe("a matched name that the breakdown leaves unlinked", () => {
    const unlinked = (m: string | null) => ({ "2026-01": [e("N", 11800, null), e("M", 5900, m)] });
    const matched = (n: string | null) => fileOf({ "2026-01": [e("N", 11800, n), e("M", 5900, "b")] }).supplierMatches;

    it("flags all suppliers when its match is removed", async () => {
      archive("file-1", unlinked(null));
      const before = { supplierMatches: matched("a"), monthlyBreakdown: unlinked(null) };
      const supplierMatches = matched(null);
      const after = { supplierMatches, monthlyBreakdown: withTrustedSupplierIds(before.monthlyBreakdown, supplierMatches) };
      await review(before, after);
      expect(flagged()).toEqual([undefined]);
    });

    it("flags all suppliers when it loses its match while another name changes", async () => {
      archive("file-1", unlinked("b"));
      const before = { supplierMatches: matched("a"), monthlyBreakdown: unlinked("b") };
      const after = fileOf({ "2026-01": [e("N", 11800, null), e("M", 5901, "b")] });
      await review(before, after);
      expect(flagged()).toEqual([undefined]);
    });
  });

  it("never skips a session whose amount moved (random files and edits, links out of sync, other files)", async () => {
    let seed = 11;
    const rand = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
    const pick = <T,>(list: T[]) => list[rand(list.length)];
    const ids = [null, "a", "b", "c", "d"];
    const names = ["N", "M", "K", "L"];
    const months = ["2026-01", "2026-02", "2026-03"];
    const periods = [["2026-01-01", "2026-03-31"], ["2026-01-01", "2026-01-31"], ["2026-02-01", "2026-02-28"], ["2026-03-01", "2026-03-31"]];
    type File = { data: FileSupplierData; period: string[]; createdAt: Date };

    const randomFile = (): File => {
      const links = new Map(names.map((n) => [n, pick(ids)]));
      const monthlyBreakdown = Object.fromEntries(
        months.map((m) => [m, names.filter(() => rand(3)).map((n) => e(n, rand(500) / 100, links.get(n)!))])
      );
      return { data: fileOf(monthlyBreakdown), period: pick(periods), createdAt: new Date(2026, 5, 1 + rand(20)) };
    };
    const drift = (breakdown: MonthlyBreakdown) => {
      const copy = structuredClone(breakdown);
      for (const x of Object.values(copy).flat()) if (!rand(6)) x.supplierId = pick(ids);
      return copy;
    };
    // createReconciliationSession: the archive, else the newest overlapping file.
    const amount = (id: string, [from, to]: string[], year: MonthlyBreakdown, files: File[]) => {
      const archived = getAmountForPeriod(year, id, from, to);
      if (archived !== null) return archived;
      const file = files
        .filter((f) => f.period[0] <= to && f.period[1] >= from)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      if (!file) return 0;
      const own = getAmountForPeriod(file.data.monthlyBreakdown, id, from, to);
      if (own !== null || file.period[0] !== from || file.period[1] !== to) return own ?? 0;
      return file.data.supplierMatches.filter((m) => trustedSupplierId(m) === id).at(-1)?.amount ?? 0;
    };

    let scoped = 0;
    let skipped = 0;
    for (let i = 0; i < 4000; i++) {
      const file = randomFile();
      const other = rand(2) ? randomFile() : null;
      const before = file.data;
      if (!rand(3)) before.monthlyBreakdown = drift(before.monthlyBreakdown!);
      const year = rand(3) ? structuredClone(before.monthlyBreakdown!) : drift(before.monthlyBreakdown!);

      // The review screen re-links names; a reprocess may also change amounts.
      const supplierMatches = before.supplierMatches.map((m) => ({ ...m }));
      for (let k = rand(3); k >= 0 && supplierMatches.length; k--) {
        const m = pick(supplierMatches);
        m.matchedSupplierId = pick(ids);
        m.confidence = m.matchedSupplierId ? pick([1, 1, 0.9]) : 0;
        m.matchType = m.confidence === 1 ? "manual" : "fuzzy_name";
        if (!rand(4)) m.amount = rand(500) / 100;
      }
      let monthlyBreakdown = withTrustedSupplierIds(before.monthlyBreakdown!, supplierMatches);
      if (!rand(4)) for (const x of Object.values(monthlyBreakdown).flat()) if (!rand(5)) x.amount = rand(500) / 100;
      if (!rand(8)) monthlyBreakdown = drift(monthlyBreakdown);
      const after = { supplierMatches, monthlyBreakdown };

      archive("file-1", year);
      state.rows.set(uploadedFile, [
        { status: "approved", createdAt: file.createdAt },
        ...(other ? [{ id: "file-2", createdAt: other.createdAt, monthTxns: rand(2) ? { "2026-02": 4 } : {} }] : []),
      ]);
      state.flag.mockClear();
      state.written = year;
      await review(before, after);

      const others = other ? [other] : [];
      for (const [, from, to, suppliers] of state.flag.mock.calls as unknown as Array<[string, string, string, string[] | undefined]>) {
        if (!suppliers) continue;
        scoped++;
        for (const period of periods.filter((p) => p[0] <= to && p[1] >= from)) {
          for (const id of ["a", "b", "c", "d"].filter((s) => !suppliers.includes(s))) {
            skipped++;
            const was = amount(id, period, year, [file, ...others]);
            const is = amount(id, period, state.written as MonthlyBreakdown, [{ ...file, data: after }, ...others]);
            expect(is, `run ${i}, supplier ${id}, ${period}`).toBe(was);
          }
        }
      }
    }
    expect(scoped).toBeGreaterThan(300);
    expect(skipped).toBeGreaterThan(1000);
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
