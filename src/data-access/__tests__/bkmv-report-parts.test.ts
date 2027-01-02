import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, type Table } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";

const tables = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]> }));

vi.mock("@/db", () => ({
  database: {
    select: () => {
      let rows: unknown[] = [];
      const query = {
        from: (table: Table) => {
          rows = tables.rows[getTableName(table)] ?? [];
          return query;
        },
        innerJoin: () => query,
        where: () => query,
        orderBy: () => query,
        limit: () => query,
        then: (resolve: (value: unknown[]) => unknown) => resolve(rows),
      };
      return query;
    },
  },
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/data-access/bkmvSmallSuppliers", () => ({
  getSmallSupplierNamesSet: async () => new Set(["קיוסק הפינה"]),
}));
vi.mock("@/data-access/vatRates", () => ({
  DEFAULT_VAT_RATE: 0.18,
  getVatRateForDate: async () => 0.18,
}));

import { bkmvResultPart } from "../bkmv-result-part";
import { getCommissionRevenueReport } from "../commission-revenue-report";
import { getUnauthorizedSuppliersReport } from "../unauthorized-suppliers";

/** Values the column can hold besides the expected object. */
const ODD_RESULTS = [null, [], "not json", 7, {}, { revenueMonthlyBreakdown: null, supplierMatches: null }];

beforeEach(() => {
  tables.rows = {};
});

describe("bkmvResultPart", () => {
  it("extracts one key and falls back to the column for anything that is not an object", () => {
    const { sql, params } = new PgDialect().sqlToQuery(bkmvResultPart("supplierMatches"));
    expect(params).toEqual(["supplierMatches", "supplierMatches"]);
    expect(sql.replace(/\s+/g, " ")).toBe(
      `( select case when part is not null then jsonb_build_object($1::text, part) ` +
        `when jsonb_typeof("uploaded_file"."bkmv_processing_result") <> 'object' then "uploaded_file"."bkmv_processing_result" end ` +
        `from (select "uploaded_file"."bkmv_processing_result" -> $2::text as part offset 0) as extracted )`
    );
  });

  it("decodes an object stored as a string, as the column does", () => {
    const fragment = bkmvResultPart("supplierMatches") as unknown as {
      decoder: { mapFromDriverValue(value: unknown): unknown };
    };
    expect(fragment.decoder.mapFromDriverValue('{"supplierMatches":[]}')).toEqual({ supplierMatches: [] });
    expect(fragment.decoder.mapFromDriverValue("not json")).toBe("not json");
  });
});

describe("getCommissionRevenueReport", () => {
  const entry = (supplierId: string | null, supplierName: string, amount: number) => ({
    supplierId,
    supplierName,
    amount,
    transactionCount: 1,
  });

  it("classifies a repeated name per supplier and keeps the newest file of a month", async () => {
    const file = (revenueMonthlyBreakdown: Record<string, number>) => ({
      franchiseeId: "f1",
      processingResult: { revenueMonthlyBreakdown },
    });
    tables.rows = {
      uploaded_file: [
        ...ODD_RESULTS.map((processingResult) => ({ franchiseeId: "f1", processingResult })),
        file({ "2026-10": 1000, "2026-09": 5 }),
        file({ "2026-10": 9999, "2026-11": 500 }),
      ],
      franchisee_bkmv_year: [
        { franchiseeId: "f1", monthlyBreakdown: null },
        {
          franchiseeId: "f1",
          monthlyBreakdown: {
            "2026-09": [entry("s1", "ספק א", 1_000_000)],
            "2026-10": [
              entry("s1", "ספק א סניף", 118),
              // Same text on another supplier is a fuzzy match, and stays out
              entry("s2", "ספק א סניף", 7000),
              entry(null, "קיוסק, הפינה", 59),
              entry(null, "לא מוכר", 8000),
              entry(null, "", 9000),
            ],
            "2026-11": [entry("s1", "ספק א סניף", 236), entry("s2", "ספק ב", 40)],
          },
        },
      ],
      supplier: [
        { id: "s1", name: "ספק א", code: "S1", bkmvAliases: null, vatExempt: false },
        { id: "s2", name: "ספק ב", code: "S2", bkmvAliases: [], vatExempt: true },
      ],
      franchisee: [{ id: "f1", name: "מסעדה", code: "F1", brandId: "b1" }],
      brand: [{ id: "b1", nameHe: "מותג" }],
    };

    const report = await getCommissionRevenueReport({ year: 2026, startMonth: 10, endMonth: 12 });

    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]).toMatchObject({
      totalRevenue: 1500,
      totalSupplierPurchases: 453,
      totalSupplierPurchasesBeforeVat: 390,
      revenueBreakdown: [
        { month: "2026-10", amount: 1000 },
        { month: "2026-11", amount: 500 },
      ],
    });
    expect(
      report.rows[0].supplierBreakdown.map((s) => [s.supplierName, s.supplierId, s.amount, s.isSmallSupplier])
    ).toEqual([
      ["ספק א סניף", "s1", 354, false],
      ["קיוסק, הפינה", null, 59, true],
      ["ספק ב", "s2", 40, false],
    ]);
  });
});

describe("getUnauthorizedSuppliersReport", () => {
  it("adds up unmatched names and ignores files without usable matches", async () => {
    const file = (bkmvProcessingResult: unknown) => ({
      franchiseeId: "f1",
      franchiseeName: "מסעדה",
      brandNameHe: "מותג",
      periodStartDate: "2026-10-01",
      periodEndDate: "2026-10-31",
      bkmvProcessingResult,
      createdAt: new Date(2026, 10, 1),
    });
    const match = (bkmvName: string, amount: number, matchedSupplierId: string | null) => ({
      bkmvName,
      amount,
      transactionCount: 2,
      matchedSupplierId,
    });
    tables.rows = {
      uploaded_file: [
        ...ODD_RESULTS.map(file),
        file({ supplierMatches: [match("Foo", 10, null), match("ספק", 99, "s1")] }),
        file({ supplierMatches: [match("foo ", 5, null)] }),
      ],
    };

    const report = await getUnauthorizedSuppliersReport();

    expect(report.summary).toMatchObject({ totalUnauthorizedSuppliers: 1, totalAmount: 15, totalTransactions: 4 });
    expect(report.suppliers[0]).toMatchObject({ bkmvName: "Foo", totalAmount: 15, fileCount: 2 });
  });
});
