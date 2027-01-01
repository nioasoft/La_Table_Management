import { getTableColumns, getTableName } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in Postgres: answers each query from `tables`, by column name. */
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  queries: [] as { sql: string; params: unknown[] }[],
  statsRows: [] as unknown[][],
}));

vi.mock("@/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return {
    database: drizzle(async (text, params) => {
      h.queries.push({ sql: text, params });
      const [, columns, table] = /^select (.*?) from "(\w+)"/.exec(text)!;
      if (table === "file_request" && text.includes("group by")) return { rows: h.statsRows };
      const inList = /"(\w+)" in \(/.exec(text);
      const rows = h.tables[table].filter((row) => !inList || params.includes(row[inList[1]]));
      if (text.includes("group by")) {
        const counts = new Map<unknown, number>();
        for (const row of rows) counts.set(row.upload_link_id, (counts.get(row.upload_link_id) ?? 0) + 1);
        return { rows: [...counts] };
      }
      const names = [...columns.matchAll(/"(\w+)"/g)].map((match) => match[1]);
      return { rows: rows.map((row) => names.map((name) => row[name] ?? null)) };
    }),
  };
});
vi.mock("@/lib/email/service", () => ({ sendEmailWithTemplate: vi.fn() }));

import { emailTemplate, fileRequest, uploadLink, uploadedFile } from "@/db/schema";
import { getFileRequestById, getFileRequests, getFileRequestStats } from "../fileRequests";

const DAY = "2026-01-05 09:00:00";

function add(table: PgTable, row: Record<string, unknown>) {
  const known = Object.values(getTableColumns(table)).map((column) => column.name);
  expect(known).toEqual(expect.arrayContaining(Object.keys(row)));
  (h.tables[getTableName(table)] ??= []).push(row);
}

const request = (id: string, row: Record<string, unknown>) =>
  add(fileRequest, {
    id,
    entity_type: "supplier",
    entity_id: "s1",
    document_type: "settlement_report",
    recipient_email: "x@example.test",
    status: "sent",
    created_at: DAY,
    updated_at: DAY,
    ...row,
  });

const summary = (rows: Awaited<ReturnType<typeof getFileRequests>>) =>
  rows.map((r) => [r.id, r.entityName, r.uploadLink?.id ?? null, r.uploadUrl, r.filesUploaded, r.emailTemplate?.id ?? null]);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.test");
  h.queries = [];
  h.statsRows = [];
  h.tables = {
    supplier: [{ id: "s1", name: "ספק" }, { id: "same", name: "ספק זהה" }],
    franchisee: [{ id: "f1", name: "זכיין" }, { id: "same", name: "זכיין זהה" }],
    brand: [{ id: "b1", name: "wrong", name_he: "מותג" }],
  };
  for (const id of ["l1", "l2"]) add(uploadLink, { id, token: `token-${id}`, name: id, status: "active", created_at: DAY, updated_at: DAY });
  for (const [id, link] of [["u1", "l1"], ["u2", "l1"], ["u3", null]]) add(uploadedFile, { id, upload_link_id: link });
  add(emailTemplate, { id: "t1", name: "t", code: "t", created_at: DAY, updated_at: DAY });
});

describe("file requests with their related data", () => {
  it("gives every request its own name, link, file count and template, in the order read", async () => {
    request("r1", { upload_link_id: "l2", email_template_id: "t1" });
    request("r2", { upload_link_id: "l1" });
    request("r3", { entity_type: "franchisee", entity_id: "f1", upload_link_id: "l1" });
    request("r4", { entity_type: "brand", entity_id: "b1" });
    request("r5", { entity_type: "franchisee", entity_id: "same" });
    request("r6", { entity_id: "same" });
    request("r7", { entity_id: "deleted", upload_link_id: "gone", email_template_id: "gone" });
    request("r8", { entity_type: "other" });

    expect(summary(await getFileRequests({ includeExpired: true }))).toEqual([
      ["r1", "ספק", "l2", "https://app.test/upload/token-l2", 0, "t1"],
      ["r2", "ספק", "l1", "https://app.test/upload/token-l1", 2, null],
      ["r3", "זכיין", "l1", "https://app.test/upload/token-l1", 2, null],
      ["r4", "מותג", null, null, 0, null],
      ["r5", "זכיין זהה", null, null, 0, null],
      ["r6", "ספק זהה", null, null, 0, null],
      ["r7", null, null, null, 0, null],
      ["r8", null, null, null, 0, null],
    ]);
  });

  it("asks once per table however many requests there are, and never reads file contents", async () => {
    for (let i = 0; i < 50; i++) request(`r${i}`, { upload_link_id: "l1", email_template_id: "t1" });
    expect(await getFileRequests({ includeExpired: true })).toHaveLength(50);
    expect(h.queries).toHaveLength(5);
    expect(h.queries.map((q) => q.sql).join()).not.toContain("bkmv_processing_result");
  });

  it("asks nothing more when there are no requests", async () => {
    h.tables.file_request = [];
    expect(await getFileRequests()).toEqual([]);
    expect(await getFileRequestById("none")).toBeNull();
    expect(h.queries).toHaveLength(2);
  });

  it("filters by period in the query, as a string and not as text that looks the same", async () => {
    h.tables.file_request = [];
    await getFileRequests({ entityType: "supplier", includeExpired: true, periodKey: "2026-Q4" });
    expect(h.queries[0].sql).toContain(`"metadata"->'periodKey' = to_jsonb($2::text)`);
    expect(h.queries[0].params).toEqual(["supplier", "2026-Q4"]);
    await getFileRequests({ includeExpired: true });
    expect(h.queries[1].sql).not.toContain("periodKey");
  });
});

describe("file request stats", () => {
  it("adds up the statuses and averages only submitted requests", async () => {
    // status, requests, requests with both dates, whole days between them
    h.statsRows = [["sent", 3, "3", "90"], ["submitted", 5, "4", "10"], ["cancelled", 2, "0", "0"]];
    expect(await getFileRequestStats()).toEqual({
      total: 10,
      byStatus: { pending: 0, sent: 3, in_progress: 0, submitted: 5, expired: 0, cancelled: 2 },
      submissionRate: 62.5,
      averageResponseDays: 2.5,
    });
    expect(h.queries).toHaveLength(1);
  });

  it("has no average without an answered request", async () => {
    h.statsRows = [["submitted", 1, "0", "0"]];
    expect(await getFileRequestStats()).toMatchObject({ total: 1, submissionRate: 100, averageResponseDays: null });
    h.statsRows = [];
    expect(await getFileRequestStats()).toMatchObject({ total: 0, submissionRate: 0, averageResponseDays: null });
  });
});
