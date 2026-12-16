import { readdirSync } from "node:fs";
import { resolve } from "node:path";

import type { AnyPgTable } from "drizzle-orm/pg-core";
import { NextRequest, type NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { franchisee, gmailSyncLog, inboundReviewQueue } from "@/db/schema";

/**
 * Every cron route runs only for a caller that presents CRON_SECRET.
 *
 * The database, the cron log and email are doubles. Each job is given data that
 * makes it send an email, so "a rejected request sends nothing" is checked
 * against a job that would otherwise have sent.
 */

const SECRET = "test-cron-secret";

const doubles = vi.hoisted(() => ({
  rowsByTable: new Map<unknown, unknown[]>(),
  select: vi.fn(),
  startCronLog: vi.fn(),
  complete: vi.fn(),
  sendDirectEmail: vi.fn(),
}));

vi.mock("@/db", () => ({ database: { select: doubles.select } }));
vi.mock("@/lib/cron-logger", () => ({ startCronLog: doubles.startCronLog }));
vi.mock("@/lib/email/service", () => ({ sendDirectEmail: doubles.sendDirectEmail }));

type Handler = (request: NextRequest) => Promise<NextResponse>;

/** A drizzle select chain that resolves to the rows registered for its table. */
function selectChain() {
  let rows: unknown[] = [];
  const chain: Record<string, unknown> = {
    from: (table: AnyPgTable) => {
      rows = doubles.rowsByTable.get(table) ?? [];
      return chain;
    },
    then: (onOk: (r: unknown[]) => unknown, onError: (e: unknown) => unknown) =>
      Promise.resolve(rows).then(onOk, onError),
  };
  for (const step of ["innerJoin", "where", "groupBy", "orderBy", "limit"]) {
    chain[step] = () => chain;
  }
  return chain;
}

function request(job: string, authorization: string | null, query = ""): NextRequest {
  return new NextRequest(`http://localhost/api/cron/${job}${query}`, {
    headers: authorization === null ? {} : { authorization },
  });
}

async function handlers(job: string): Promise<Partial<Record<"GET" | "POST", Handler>>> {
  return import(`../${job}/route.ts`);
}

async function get(job: string, authorization: string | null, query?: string) {
  const { GET } = await handlers(job);
  return GET!(request(job, authorization, query));
}

function expectNothingTouched() {
  expect(doubles.startCronLog).not.toHaveBeenCalled();
  expect(doubles.select).not.toHaveBeenCalled();
  expect(doubles.sendDirectEmail).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("ALERT_RECIPIENTS", "office@example.com");
  vi.spyOn(console, "error").mockImplementation(() => {});

  doubles.select.mockReset().mockImplementation(selectChain);
  doubles.complete.mockReset().mockResolvedValue(undefined);
  doubles.startCronLog.mockReset().mockResolvedValue({ id: "log-1", complete: doubles.complete });
  doubles.sendDirectEmail.mockReset().mockResolvedValue({ success: true });

  const now = new Date();
  doubles.rowsByTable.clear();
  doubles.rowsByTable.set(franchisee, [
    { id: "f-1", name: "Branch One", code: "B1", aliases: ["Shared Alias"], isActive: true },
    { id: "f-2", name: "Branch Two", code: "B2", aliases: ["Shared Alias"], isActive: true },
  ]);
  doubles.rowsByTable.set(inboundReviewQueue, [
    { id: "q-1", status: "failed", count: 1, createdAt: now, emailReceivedAt: null },
  ]);
  doubles.rowsByTable.set(
    gmailSyncLog,
    [1, 2, 3].map((id) => ({ id, errorCount: 1, documentsCreated: 0, subject: "Report", runStartedAt: now })),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe.each(["inbound-review-summary", "email-pipeline-health", "franchisee-alias-collision"])(
  "GET /api/cron/%s",
  (job) => {
    it.each([
      ["no authorization header", null],
      ["a wrong secret", "Bearer not-the-secret"],
      ["an empty bearer", "Bearer "],
      ["the secret without the Bearer scheme", SECRET],
    ])("answers 401 and does nothing for %s", async (_case, authorization) => {
      const response = await get(job, authorization);

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Unauthorized" });
      expectNothingTouched();
    });

    it("does not let the manual-run flags stand in for the secret", async () => {
      const response = await get(job, null, "?source=manual&skip_email=true");

      expect(response.status).toBe(401);
      expectNothingTouched();
    });

    it.each([
      ["missing", undefined],
      ["empty", ""],
    ])("answers 503 and does nothing when CRON_SECRET is %s", async (_case, value) => {
      vi.stubEnv("CRON_SECRET", value);

      const response = await get(job, `Bearer ${value}`);

      expect(response.status).toBe(503);
      expectNothingTouched();
    });

    it("runs the job and sends its email for the right secret", async () => {
      const response = await get(job, `Bearer ${SECRET}`);

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ ok: true, emailsSent: 1 });
      expect(doubles.startCronLog).toHaveBeenCalledWith(job, "cron");
      expect(doubles.sendDirectEmail).toHaveBeenCalledTimes(1);
    });

    it("still honours source=manual and skip_email for the right secret", async () => {
      const response = await get(job, `Bearer ${SECRET}`, "?source=manual&skip_email=true");

      expect(response.status).toBe(200);
      expect(doubles.startCronLog).toHaveBeenCalledWith(job, "manual");
      expect(doubles.sendDirectEmail).not.toHaveBeenCalled();
    });

    it("keeps failure detail in the logs and out of the response", async () => {
      const detail = "relation internal_table does not exist";
      doubles.select.mockImplementation(() => {
        throw new Error(detail);
      });

      const response = await get(job, `Bearer ${SECRET}`);

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ ok: false, error: "Internal server error" });
      expect(doubles.complete).toHaveBeenCalledWith({ totalFailed: 1 }, detail);
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining(job),
        expect.objectContaining({ message: detail }),
      );
    });
  },
);

/** Catches the next cron route that is added without the check. */
describe("every route under /api/cron", () => {
  const jobs = readdirSync(resolve(__dirname, ".."), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== "__tests__")
    .map((entry) => entry.name);

  it.each(jobs)("%s rejects a request without the secret", async (job) => {
    const { GET, POST } = await handlers(job);
    const exported = [GET, POST].filter((handler) => handler !== undefined);

    expect(exported.length).toBeGreaterThan(0);
    for (const handler of exported) {
      expect((await handler(request(job, null))).status).toBe(401);
    }
    expectNothingTouched();
  });
});
