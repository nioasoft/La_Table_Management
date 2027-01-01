import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  full: vi.fn(),
  overview: vi.fn(),
  rows: vi.fn(),
}));

vi.mock("@/lib/api-middleware", () => ({
  requireAdminOrSuperUser: async () => ({ user: { id: "admin-1" } }),
  isAuthError: (r: unknown) => r instanceof Response,
}));
vi.mock("@/data-access/commissions", () => ({
  getCommissionReportData: h.full,
  getCommissionReportOverview: h.overview,
  getCommissionReportDetailRows: h.rows,
  getAllBrands: async () => [{ id: "b-1", nameHe: "מותג", nameEn: null, code: "B" }],
}));
vi.mock("@/data-access/suppliers", () => ({
  getActiveVisibleSuppliers: async () => [{ id: "s-1", name: "ספק", code: "S" }],
}));

import { GET } from "@/app/api/commissions/report/route";

const call = (query = "") =>
  GET(new NextRequest(`http://localhost/api/commissions/report${query}`));
const expectedFilters = {
  brands: [{ id: "b-1", nameHe: "מותג", nameEn: null }],
  suppliers: [{ id: "s-1", name: "ספק", code: "S" }],
  statuses: ["pending", "calculated", "approved", "paid", "cancelled"],
};

beforeEach(() => {
  vi.clearAllMocks();
  h.full.mockResolvedValue({ summary: {}, details: [{ id: "c-1" }] });
  h.overview.mockResolvedValue({ summary: {} });
  h.rows.mockResolvedValue([{ id: "c-1" }]);
});

describe("GET /api/commissions/report view", () => {
  it.each(["", "?view=other"])("returns the full report for %j", async (query) => {
    expect(await (await call(query)).json()).toEqual({
      report: { summary: {}, details: [{ id: "c-1" }] },
      filters: expectedFilters,
    });
    expect(h.overview).not.toHaveBeenCalled();
    expect(h.rows).not.toHaveBeenCalled();
  });

  it("summary never loads the detail rows", async () => {
    expect(await (await call("?view=summary")).json()).toEqual({
      report: { summary: {} },
      filters: expectedFilters,
    });
    expect(h.full).not.toHaveBeenCalled();
    expect(h.rows).not.toHaveBeenCalled();
  });

  it("details returns only the rows", async () => {
    expect(await (await call("?view=details")).json()).toEqual({ details: [{ id: "c-1" }] });
    expect(h.full).not.toHaveBeenCalled();
    expect(h.overview).not.toHaveBeenCalled();
  });

  it("every view gets the same filters", async () => {
    const id = "70cc2dc5-b094-49b0-826e-200e1e576a2f";
    const query = `startDate=2026-10-01&endDate=2026-12-31&supplierId=${id}&brandId=${id}&status=paid`;
    await call(`?${query}`);
    await call(`?${query}&view=summary`);
    await call(`?${query}&view=details`);
    expect(h.full.mock.calls[0][0]).toMatchObject({
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      supplierId: id,
      brandId: id,
      status: "paid",
    });
    expect(h.overview.mock.calls[0]).toEqual(h.full.mock.calls[0]);
    expect(h.rows.mock.calls[0]).toEqual(h.full.mock.calls[0]);
  });

  it.each(["summary", "details"])("%s rejects an invalid filter", async (view) => {
    expect((await call(`?view=${view}&status=nope`)).status).toBe(400);
  });
});
