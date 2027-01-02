import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, describe, expect, it, vi } from "vitest";

const queries = vi.hoisted(() => [] as { sql: string; params: unknown[] }[]);

vi.mock("@/db", () => ({
  database: drizzle(async (sql, params) => {
    queries.push({ sql, params });
    // A row whose every column holds its own selected name
    const columns = sql.slice("select ".length, sql.indexOf(" from ")).split(", ");
    return { rows: [columns] };
  }),
}));

import { getClientDocumentById, getClientDocuments } from "@/data-access/client-documents";

const HEAVY = ["processingResult", "ocrResult"];

describe("getClientDocuments", () => {
  beforeEach(() => {
    queries.length = 0;
  });

  it("neither reads nor returns the parser output and the OCR text", async () => {
    const [row] = await getClientDocuments();
    expect(queries[0].sql).not.toMatch(/processing_result|ocr_result/);
    for (const key of HEAVY) expect(row).not.toHaveProperty(key);
  });

  it("returns every other field of the single document", async () => {
    const [row] = await getClientDocuments();
    const full = await getClientDocumentById("doc");
    expect(full).toMatchObject({
      processingResult: expect.stringContaining("processing_result"),
      ocrResult: expect.stringContaining("ocr_result"),
    });
    expect(Object.keys(row)).toEqual(Object.keys(full!).filter((key) => !HEAVY.includes(key)));
    // Same column behind each field
    for (const key of ["id", "fileUrl", "totalAmount", "clientName", "franchiseeName"] as const)
      expect(row[key]).toBe(full![key]);
  });

  it("keeps the filters, the newest-first order and the page", async () => {
    await getClientDocuments({ clientId: "c", periodMonth: 11, periodYear: 2026, limit: 5 });
    const { sql, params } = queries[0];
    expect(sql).toMatch(
      /where \("client_document"."client_id" = \$1 and "client_document"."period_month" = \$2 and "client_document"."period_year" = \$3\) order by "client_document"."updated_at" desc limit \$4/
    );
    expect(params).toEqual(["c", 11, 2026, 5]);
  });
});
