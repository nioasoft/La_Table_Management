import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rebuildReconciliationSession } from "@/data-access/reconciliation-v2";
import { ReconciliationSessionError } from "@/lib/reconciliation-session-errors";
import { POST } from "../route";

vi.mock("@/lib/api-middleware", () => ({
  isAuthError: () => false,
  requireAdminOrSuperUser: async () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/data-access/reconciliation-v2", () => ({ rebuildReconciliationSession: vi.fn() }));

const rebuild = vi.mocked(rebuildReconciliationSession);

async function post() {
  const res = await POST(new NextRequest("http://localhost/x", { method: "POST" }), {
    params: Promise.resolve({ sessionId: "s-1" }),
  });
  return { status: res.status, body: await res.json() };
}

describe("POST /sessions/[sessionId]/rebuild errors", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("does not call a failed insert 'archived' because the SQL names archived_at", async () => {
    // What Drizzle threw for דגי הקיבוצים Q3 2026: run 29 already existed.
    const cause = Object.assign(new Error("duplicate key value"), { code: "23505" });
    rebuild.mockRejectedValue(
      Object.assign(
        new Error('Failed query: insert into "reconciliation_session" ("id", "archived_at") values'),
        { cause }
      )
    );
    expect(await post()).toEqual({ status: 500, body: { error: "שגיאה בבניית הסשן מחדש" } });
  });

  it.each([
    ["not_found", 404],
    ["archived", 409],
    ["no_supplier_file", 409],
  ] as const)("maps %s to %i", async (code, status) => {
    rebuild.mockRejectedValue(new ReconciliationSessionError(code, "x"));
    expect((await post()).status).toBe(status);
  });
});
