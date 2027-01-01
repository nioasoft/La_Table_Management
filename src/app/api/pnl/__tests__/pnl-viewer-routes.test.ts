import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

/** View-only users: what they reach, what they get, and that nothing else opens to them. The gates are the real ones. */
const h = vi.hoisted(() => ({
  session: null as { id: string; role: string | null; status: string } | null,
  row: null as { role: string | null; status: string; permissions: null } | null,
  pnl: {
    getPnlCompany: vi.fn(),
    listPnlCompanies: vi.fn(),
    loadMovements: vi.fn(),
    loadReportSource: vi.fn(),
    listOutsideChecks: vi.fn(),
  },
  publication: {
    getPublication: vi.fn(),
    savePublication: vi.fn(),
    withdrawPublication: vi.fn(),
    viewerCompanies: vi.fn(),
    viewerReportOf: vi.fn(),
    viewerMovementsOf: vi.fn(),
    companyNamesByUser: vi.fn(),
    listUserCompanies: vi.fn(),
    saveUserCompanies: vi.fn(),
  },
}));

vi.mock("@/utils/auth", () => ({
  auth: { api: { getSession: async () => h.session && { session: { id: "s", userId: h.session.id }, user: h.session } } },
}));
vi.mock("@/data-access/users", () => ({ getUserById: async () => h.row, getUsers: async () => [{ id: "u-2" }], getPendingUsers: async () => [], getUserStats: async () => null }));
vi.mock("@/data-access/pnl", () => h.pnl);
vi.mock("@/data-access/pnl-publication", () => h.publication);
vi.mock("@/data-access/pnl-revenue-check", () => ({ loadRevenueCheckSource: async () => null }));

import { PUT as putPublication } from "@/app/api/pnl/companies/[id]/publication/route";
import { GET as adminMovements } from "@/app/api/pnl/companies/[id]/movements/route";
import { GET as adminReport } from "@/app/api/pnl/companies/[id]/report/route";
import { GET as adminCompanies } from "@/app/api/pnl/companies/route";
import { GET as viewerMovements } from "@/app/api/pnl/viewer/companies/[id]/movements/route";
import { GET as viewerExport } from "@/app/api/pnl/viewer/companies/[id]/export/route";
import { GET as viewerReportRoute } from "@/app/api/pnl/viewer/companies/[id]/report/route";
import { GET as viewerCompanies } from "@/app/api/pnl/viewer/route";
import { GET as getUserCompanies, PUT as putUserCompanies } from "@/app/api/users/[userId]/pnl-companies/route";
import { GET as getUsersRoute } from "@/app/api/users/route";
import { requireAdminOrSuperUser, requireAnyAuthenticatedUser, requireAuth, requireSuperUser } from "@/lib/api-middleware";
import { buildReport } from "@/lib/pnl/build-report";
import { PUBLISHED_VIEW, viewerReport } from "@/lib/pnl/publication";

const signIn = (role: string | null, status = "active", sessionStatus = status) => {
  h.session = { id: "u-1", role, status: sessionStatus };
  h.row = { role, status, permissions: null };
};
const get = (path: string) => new NextRequest(`http://localhost/api${path}`);
const put = (path: string, body: unknown) => new NextRequest(`http://localhost/api${path}`, { method: "PUT", body: JSON.stringify(body) });
const ctx = (id = "c-1") => ({ params: Promise.resolve({ id }) });
const userCtx = { params: Promise.resolve({ userId: "u-2" }) };
const data = async (res: Response) => ((await res.json()) as { data: unknown }).data;

const source = {
  sections: [
    { id: "revenue", name: "הכנסות", kind: "revenue", position: 1, defaultOpen: true },
    { id: "rent", name: "שכירות", kind: "expense", position: 2, defaultOpen: false },
  ],
  sortCodeSections: new Map([[700, "revenue"], [730, "rent"]]),
  accounts: [
    { accountKey: "ה", name: "הכנסות", displayName: null, sortCode: 700, sectionId: null },
    { accountKey: "ש", name: "שכירות", displayName: null, sortCode: 730, sectionId: null },
  ],
  amounts: [
    { accountKey: "ה", month: "2026-11", amount: 1000 },
    { accountKey: "ש", month: "2026-11", amount: -100 },
  ],
  settings: [],
} as const;
const report = viewerReport(buildReport({ ...source, month: "2026-11", view: PUBLISHED_VIEW, flagUntil: "2026-11" }));
const movement = (id: number, accountKey: string, valueDate: string) => ({ id, accountKey, valueDate, docDate: valueDate, reference1: null, reference2: null, details: null, amount: -1 });

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  signIn("franchisee_owner");
  h.pnl.getPnlCompany.mockImplementation(async (id: string) => (id === "c-1" ? { id, fileName: "demo", nameHe: "מסעדה" } : null));
  h.pnl.loadReportSource.mockResolvedValue(source);
  h.pnl.listPnlCompanies.mockResolvedValue([{ id: "c-1", nameHe: "מסעדה", refreshedAt: null }]);
  h.publication.listUserCompanies.mockResolvedValue([]);
  h.publication.saveUserCompanies.mockResolvedValue(true);
  h.publication.savePublication.mockResolvedValue(1);
  h.publication.viewerCompanies.mockResolvedValue([{ id: "c-1", nameHe: "מסעדה", months: ["2026-11"] }]);
  h.publication.viewerReportOf.mockImplementation(async (user: string, company: string, month: string) =>
    user === "u-1" && company === "c-1" && month === "2026-11" ? { report, nameHe: "מסעדה" } : null
  );
  h.publication.viewerMovementsOf.mockImplementation(async (user: string, company: string, month: string) =>
    user === "u-1" && company === "c-1" && month === "2026-11"
      ? { report, movements: [movement(1, "ש", "2026-11-05"), movement(2, "ש", "2026-10-05"), movement(3, "ה", "2026-11-06")] }
      : null
  );
});

const viewerCalls: Array<[string, (id?: string, month?: string) => Promise<Response>]> = [
  ["report", (id, month = "2026-11") => viewerReportRoute(get(`/pnl/viewer/companies/x/report?month=${month}`), ctx(id))],
  ["movements", (id, month = "2026-11") => viewerMovements(get(`/pnl/viewer/companies/x/movements?month=${month}&accountKey=ש&from=2026-11&to=2026-11`), ctx(id))],
  ["export", (id, month = "2026-11") => viewerExport(get(`/pnl/viewer/companies/x/export?month=${month}`), ctx(id))],
];

describe("what a view-only user reaches", () => {
  it.each(viewerCalls)("%s: only their restaurant and an approved month, else the same 404", async (_name, call) => {
    expect((await call()).status).toBe(200);
    const [foreign, unapproved] = [await call("c-2"), await call("c-1", "2026-10")];
    expect([foreign.status, unapproved.status]).toEqual([404, 404]);
    expect(await foreign.json()).toEqual(await unapproved.json());
  });

  it("the restaurants are asked for by the session's user, whatever the request says", async () => {
    expect((await viewerCompanies(get("/pnl/viewer?userId=u-9"))).status).toBe(200);
    expect(h.publication.viewerCompanies).toHaveBeenCalledWith("u-1");
  });

  it("gets the movements of the clicked row and months, from the approved copy only", async () => {
    const [, movements] = viewerCalls[1];
    expect(await data(await movements())).toEqual([movement(1, "ש", "2026-11-05")]);
    const section = await viewerMovements(get("/pnl/viewer/companies/x/movements?month=2026-11&sectionId=rent&from=2026-10&to=2026-11"), ctx());
    expect(((await data(section)) as unknown[]).length).toBe(2);
    const other = await viewerMovements(get("/pnl/viewer/companies/x/movements?month=2026-11&accountKey=מוסתר&from=2026-11&to=2026-11"), ctx());
    expect(other.status).toBe(404);
    expect(h.pnl.loadMovements).not.toHaveBeenCalled();
  });

  it("downloads the approved copy, named after the restaurant, and never the live ledger", async () => {
    const res = await viewerExport(get("/pnl/viewer/companies/x/export?month=2026-11"), ctx());
    expect(decodeURIComponent(res.headers.get("Content-Disposition") ?? "")).toContain("רווח והפסד מסעדה 2026-11.xlsx");
    const [sheet] = Object.values(XLSX.read(await res.arrayBuffer()).Sheets);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
    // January to November and the year so far, an amount and a percent each.
    expect(rows[2]).toHaveLength(1 + 12 * 2);
    expect(rows.find((r) => r[0] === "שכירות")?.[21]).toBe(100);
    expect(h.pnl.loadReportSource).not.toHaveBeenCalled();
  });

  it.each([
    ["no session", () => (h.session = null), 401],
    ["suspended a moment ago, session still active", () => signIn("franchisee_owner", "suspended", "active"), 403],
    ["not approved yet", () => signIn("franchisee_owner", "pending"), 403],
    ["no role", () => signIn(null), 403],
    ["staff, who have their own screen", () => signIn("super_user"), 403],
  ])("%s is refused and nothing is read", async (_name, prepare, status) => {
    prepare();
    for (const [, call] of viewerCalls) expect((await call()).status).toBe(status);
    expect((await viewerCompanies(get("/pnl/viewer"))).status).toBe(status);
    for (const [name, fn] of Object.entries(h.publication)) expect(fn, name).not.toHaveBeenCalled();
  });
});

describe("everything else is closed to a view-only user", () => {
  it.each([
    ["requireAuth", requireAuth],
    ["requireAnyAuthenticatedUser", requireAnyAuthenticatedUser],
    ["requireAdminOrSuperUser", requireAdminOrSuperUser],
    ["requireSuperUser", requireSuperUser],
  ])("%s refuses them, and a user with no role", async (_name, gate) => {
    for (const role of ["franchisee_owner", null]) {
      signIn(role);
      const result = await gate(get("/x"));
      expect(result instanceof NextResponse && result.status).toBe(403);
    }
  });

  it("the office's P&L, approvals and the users' restaurants answer 403", async () => {
    const calls = [
      adminCompanies(get("/pnl/companies")),
      adminReport(get("/pnl/companies/c-1/report?month=2026-11"), ctx()),
      adminMovements(get("/pnl/companies/c-1/movements?accountKey=ש&from=2026-11&to=2026-11"), ctx()),
      putPublication(put("/pnl/companies/c-1/publication", { month: "2026-11", approved: true }), ctx()),
      getUserCompanies(get("/users/u-2/pnl-companies"), userCtx),
      putUserCompanies(put("/users/u-1/pnl-companies", { companyIds: ["c-1"] }), userCtx),
    ];
    expect((await Promise.all(calls)).map((r) => r.status)).toEqual([403, 403, 403, 403, 403, 403]);
    for (const fn of [...Object.values(h.pnl), ...Object.values(h.publication)]) expect(fn).not.toHaveBeenCalled();
  });

  /** Reads the code, so a route added later without a gate fails here. */
  it("every API route has a staff gate, except the ones listed here", () => {
    const api = join(process.cwd(), "src/app/api");
    const files = readdirSync(api, { recursive: true, encoding: "utf8" }).filter((f) => /(^|\/)route\.tsx?$/.test(f));
    const GATE = /\b(requireAuth|requireRole|requireSuperUser|requireAdminOrSuperUser|requireAnyAuthenticatedUser|requirePnlPermission|withPnlCompany|parseAgingPatch)\(/;
    const open = files.filter((f) => !GATE.test(readFileSync(join(api, f), "utf8"))).map((f) => relative(".", f)).filter((f) => !f.startsWith("cron/"));
    expect(open.sort()).toEqual([
      "auth/[...all]/route.ts",
      "clients/email-inbound/route.ts", // its own secret
      "commissions/report/export-pdf/route.tsx", // checks the role itself
      "pnl/viewer/companies/[id]/export/route.ts",
      "pnl/viewer/companies/[id]/movements/route.ts",
      "pnl/viewer/companies/[id]/report/route.ts",
      "pnl/viewer/route.ts",
      "public/upload/[token]/route.ts",
      "webhooks/resend/route.ts",
    ]);
  });
});

describe("approving a month", () => {
  const approve = (body: unknown = { month: "2026-11", approved: true }, id?: string) => putPublication(put("/pnl/companies/x/publication", body), ctx(id));
  beforeEach(() => signIn("super_user"));

  it("freezes the report and only the movements of the months it shows", async () => {
    h.pnl.loadMovements.mockResolvedValue([movement(1, "ש", "2026-11-05"), movement(2, "ש", "2025-11-05"), movement(3, "ש", "2025-10-05")]);
    expect((await approve()).status).toBe(200);
    expect(h.pnl.loadMovements).toHaveBeenCalledWith("c-1", ["ה", "ש"], { from: "2025-11", to: "2026-11" });
    const saved = h.publication.savePublication.mock.calls[0][0];
    expect(saved).toMatchObject({ companyId: "c-1", month: "2026-11", userId: "u-1", report });
    // October 2025 is in none of the columns.
    expect(saved.movements.map((m: { id: number }) => m.id)).toEqual([1, 2]);
  });

  it("refuses a month with no data, an unknown company and a bad body, and saves nothing", async () => {
    expect((await approve({ month: "2027-03", approved: true })).status).toBe(409);
    expect((await approve(undefined, "c-2")).status).toBe(404);
    expect((await approve({ month: "2026-11" })).status).toBe(400);
    expect(h.publication.savePublication).not.toHaveBeenCalled();
  });

  it("withdraws an approval", async () => {
    expect((await approve({ month: "2026-11", approved: false })).status).toBe(200);
    expect(h.publication.withdrawPublication).toHaveBeenCalledWith("c-1", "2026-11");
    expect(h.publication.savePublication).not.toHaveBeenCalled();
  });

  it("the office's report tells when the month changed since", async () => {
    const load = async () => ((await data(await adminReport(get("/pnl/companies/x/report?month=2026-11"), ctx()))) as { publication: unknown }).publication;
    expect(await load()).toBeNull();
    h.publication.getPublication.mockResolvedValue({ version: 1, publishedAt: new Date(0), report });
    expect(await load()).toMatchObject({ changed: false });
    h.pnl.loadReportSource.mockResolvedValue({ ...source, amounts: [...source.amounts, { accountKey: "ש", month: "2026-11", amount: -5 }] });
    expect(await load()).toMatchObject({ changed: true });
  });
});

describe("a user's restaurants", () => {
  it("are set by a super user, and an unknown one is refused", async () => {
    signIn("super_user");
    const save = () => putUserCompanies(put("/users/u-2/pnl-companies", { companyIds: ["c-1"] }), userCtx);
    expect((await save()).status).toBe(200);
    expect(h.publication.saveUserCompanies).toHaveBeenCalledWith("u-2", ["c-1"], "u-1");
    h.publication.saveUserCompanies.mockResolvedValue(false);
    expect((await save()).status).toBe(404);
  });

  it("are listed beside their users, for the office only", async () => {
    h.publication.companyNamesByUser.mockResolvedValue({ "u-2": ["מסעדה"] });
    expect((await getUsersRoute(get("/users"))).status).toBe(403);
    expect(h.publication.companyNamesByUser).not.toHaveBeenCalled();
    signIn("super_user");
    expect(await (await getUsersRoute(get("/users"))).json()).toMatchObject({ companyNames: { "u-2": ["מסעדה"] } });
  });

  it("are not set by an admin", async () => {
    signIn("admin");
    expect((await putUserCompanies(put("/users/u-2/pnl-companies", { companyIds: [] }), userCtx)).status).toBe(403);
  });
});
