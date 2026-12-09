import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ role: "admin" as "none" | "admin" }));

vi.mock("@/lib/api-middleware", () => ({
  requireAdminOrSuperUser: async () =>
    h.role === "none" ? NextResponse.json({ error: "Unauthorized" }, { status: 401 }) : { user: { id: "admin-1" } },
  isAuthError: (r: unknown) => r instanceof Response,
}));
// The default deps read the DB and render through the email service; no test may reach either.
vi.mock("@/data-access/debt-aging", () => ({ loadDebtOverviewData: vi.fn(), claimReminder: vi.fn(), finishReminder: vi.fn() }));
vi.mock("@/lib/email/service", () => ({ renderTemplateWithFallback: vi.fn(), sendDirectEmail: vi.fn() }));

import { GET, handlePreview, type PreviewDeps } from "@/app/api/debt-aging/suppliers/[id]/preview/route";
import { debtCopy } from "@/lib/debt-aging/copy";
import type { SupplierPlan } from "@/lib/debt-aging/reminders";

const plan = (over: Partial<SupplierPlan> = {}): SupplierPlan => ({
  supplierId: "s-1",
  supplierName: "אברהמי",
  email: "pay@example.com",
  contactName: "טל",
  status: "dry_run",
  totalOwed: 100,
  oldestOpenDate: "2026-09-30",
  dueDate: "2026-10-31",
  paymentDay: null,
  nextDate: "2026-12-09",
  lastSentOn: null,
  lines: [],
  ...over,
});

const deps = (plans: SupplierPlan[]): PreviewDeps => ({
  loadPlans: async () => plans,
  render: async (p) => ({
    subject: "נושא",
    html: `<p>${p.supplierName}</p>`,
    text: p.supplierName,
    replyTo: ["office@latable.co.il"],
  }),
});

const body = async (res: Response) => (await res.json()) as { success: boolean; data?: Record<string, unknown>; error?: string };

describe("GET /api/debt-aging/suppliers/[id]/preview", () => {
  it("returns the email the supplier would get, with its recipient and Reply-To", async () => {
    const res = await handlePreview("s-1", deps([plan({ supplierId: "s-0" }), plan()]));
    expect(res.status).toBe(200);
    expect((await body(res)).data).toEqual({
      supplierName: "אברהמי",
      to: "pay@example.com",
      replyTo: ["office@latable.co.il"],
      subject: "נושא",
      html: "<p>אברהמי</p>",
    });
  });

  it("still previews a supplier with no email, so the screen can say who is missing one", async () => {
    const res = await handlePreview("s-1", deps([plan({ email: null, status: "no_email" })]));
    expect(res.status).toBe(200);
    expect((await body(res)).data?.to).toBeNull();
  });

  it("answers 404 in Hebrew for a supplier who owes nothing today", async () => {
    const res = await handlePreview("s-9", deps([plan()]));
    expect(res.status).toBe(404);
    expect((await body(res)).error).toBe(debtCopy.previewNotOwing);
  });

  it("rejects a caller who is not an admin before reading anything", async () => {
    h.role = "none";
    const req = new NextRequest("http://localhost/api/debt-aging/suppliers/s-1/preview");
    const res = await GET(req, { params: Promise.resolve({ id: "s-1" }) });
    h.role = "admin";
    expect(res.status).toBe(401);
  });
});
