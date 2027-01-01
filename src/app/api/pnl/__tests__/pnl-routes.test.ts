import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Every P&L route: who may call it, which company it accepts, and what it validates. */
const h = vi.hoisted(() => ({
  rights: { view: true, edit: true } as { view: boolean; edit: boolean } | null,
  data: {
    pnlRefreshStore: {},
    listPnlCompanies: vi.fn(),
    getPnlCompany: vi.fn(),
    loadReportSource: vi.fn(),
    loadMovements: vi.fn(),
    sectionAccountKeys: vi.fn(),
    loadPnlSettings: vi.fn(),
    saveSortCodeSection: vi.fn(),
    saveAccountSetting: vi.fn(),
    saveSectionTarget: vi.fn(),
    saveRentRule: vi.fn(),
    saveCell: vi.fn(),
    listOutsideChecks: vi.fn(),
    saveOutsideCheck: vi.fn(),
  },
  revenue: { loadRevenueCheckSource: vi.fn() },
  refreshCompany: vi.fn(),
}));

vi.mock("@/lib/api-middleware", () => ({
  isAuthError: (r: unknown) => r instanceof Response,
  requireAuth: async () =>
    h.rights ? { user: { id: "u-1" } } : NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
  getPnlPermission: async () => h.rights,
  requirePnlPermission: async (_req: unknown, action: "view" | "edit") => {
    if (!h.rights) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return h.rights[action] ? { user: { id: "u-1" } } : NextResponse.json({ error: "Forbidden" }, { status: 403 });
  },
}));
// No test may reach the DB or Hashavshevet.
vi.mock("@/data-access/pnl", () => h.data);
vi.mock("@/data-access/pnl-publication", () => ({ getPublication: async () => null }));
vi.mock("@/data-access/pnl-revenue-check", () => h.revenue);
vi.mock("@/lib/pnl/refresh", () => ({ refreshCompany: h.refreshCompany }));

import { GET as getAccess } from "@/app/api/pnl/access/route";
import { PUT as putCell } from "@/app/api/pnl/companies/[id]/cells/route";
import { PUT as putOutsideCheck } from "@/app/api/pnl/companies/[id]/outside-check/route";
import { GET as exportReport } from "@/app/api/pnl/companies/[id]/export/route";
import { GET as getMovements } from "@/app/api/pnl/companies/[id]/movements/route";
import { POST as postRefresh } from "@/app/api/pnl/companies/[id]/refresh/route";
import { GET as getReport } from "@/app/api/pnl/companies/[id]/report/route";
import { PATCH as patchSettings, GET as getSettings } from "@/app/api/pnl/companies/[id]/settings/route";
import { GET as listCompanies } from "@/app/api/pnl/companies/route";
import { GET as getOverview } from "@/app/api/pnl/overview/route";
import { addMonths } from "@/lib/pnl/months";

const ctx = (id = "c-1") => ({ params: Promise.resolve({ id }) });
const get = (path: string) => new NextRequest(`http://localhost/api/pnl${path}`);
const send = (method: string, path: string, body: unknown) =>
  new NextRequest(`http://localhost/api/pnl${path}`, { method, body: JSON.stringify(body) });
const json = async (res: Response) => (await res.json()) as { success: boolean; data?: Record<string, unknown>; error?: string };

const source = {
  sections: [{ id: "revenue", name: "הכנסות", kind: "revenue", position: 1, defaultOpen: true }],
  sortCodeSections: new Map([[700, "revenue"]]),
  accounts: [{ accountKey: "הכנסות", name: "הכנסות", displayName: null, sortCode: 700, sectionId: null }],
  amounts: [{ accountKey: "הכנסות", month: "2026-11", amount: 1000 }],
  settings: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  h.rights = { view: true, edit: true };
  h.data.getPnlCompany.mockImplementation(async (id: string) => (id === "c-1" ? { id, fileName: "demo", nameHe: "מסעדה" } : null));
  h.data.listPnlCompanies.mockResolvedValue([]);
  h.data.loadReportSource.mockResolvedValue(source);
  h.revenue.loadRevenueCheckSource.mockResolvedValue(null);
  h.data.loadMovements.mockResolvedValue([]);
  h.data.loadPnlSettings.mockResolvedValue({ sections: [], sortCodes: [], accounts: [] });
  h.data.saveSortCodeSection.mockResolvedValue(true);
  h.data.saveAccountSetting.mockResolvedValue(true);
  h.data.saveSectionTarget.mockResolvedValue(true);
  h.data.saveRentRule.mockResolvedValue(true);
  h.data.saveCell.mockResolvedValue(true);
  h.data.listOutsideChecks.mockResolvedValue([]);
  h.refreshCompany.mockResolvedValue({ kind: "ok", movements: 1, accounts: 1, summary: {} });
});

const reads: Array<[string, (id?: string) => Promise<Response>]> = [
  ["report", (id) => getReport(get("/companies/x/report?month=2026-11"), ctx(id))],
  ["movements", (id) => getMovements(get("/companies/x/movements?accountKey=a&from=2026-11&to=2026-11"), ctx(id))],
  ["export", (id) => exportReport(get("/companies/x/export?month=2026-11"), ctx(id))],
  ["settings", (id) => getSettings(get("/companies/x/settings"), ctx(id))],
];
const cellBody = { accountKey: "ניהול", month: "2026-11", manualAmount: -3500, checked: false, note: " מים בממוצע " };
const rentBody = { accountKey: "שכד", fromMonth: "2026-01", parts: [{ kind: "percent", share: 0.03, base: ["הכנסות"] }], fillMissing: false };
const writes: Array<[string, (id?: string) => Promise<Response>]> = [
  ["refresh", (id) => postRefresh(send("POST", "/companies/x/refresh", { month: "2026-11" }), ctx(id))],
  ["sort code", (id) => patchSettings(send("PATCH", "/companies/x/settings", { sortCode: 745, sectionId: "rent" }), ctx(id))],
  ["rent rule", (id) => patchSettings(send("PATCH", "/companies/x/settings", rentBody), ctx(id))],
  ["outside check", (id) => putOutsideCheck(send("PUT", "/companies/x/outside-check", { sectionId: "food", month: "2026-11", checked: true }), ctx(id))],
  ["cell", (id) => putCell(send("PUT", "/companies/x/cells", cellBody), ctx(id))],
];
const noDataTouched = () => {
  for (const [name, fn] of Object.entries(h.data)) if (vi.isMockFunction(fn)) expect(fn, name).not.toHaveBeenCalled();
  expect(h.revenue.loadRevenueCheckSource).not.toHaveBeenCalled();
  expect(h.refreshCompany).not.toHaveBeenCalled();
};

describe("P&L routes: who may call them", () => {
  it.each([...reads, ...writes])("%s: 401 without a session, and nothing is read", async (_name, call) => {
    h.rights = null;
    expect((await call()).status).toBe(401);
    noDataTouched();
  });

  it.each([...reads, ...writes])("%s: 403 without the P&L module, and nothing is read", async (_name, call) => {
    h.rights = { view: false, edit: false };
    expect((await call()).status).toBe(403);
    noDataTouched();
  });

  it.each(writes)("%s: 403 for a viewer", async (_name, call) => {
    h.rights = { view: true, edit: false };
    expect((await call()).status).toBe(403);
    noDataTouched();
  });

  it("the comparison is only for whoever manages the report: a viewer is refused, and nothing is read", async () => {
    for (const [rights, status] of [[null, 401], [{ view: true, edit: false }, 403]] as const) {
      h.rights = rights;
      expect((await getOverview(get("/overview?month=2026-11"))).status).toBe(status);
    }
    noDataTouched();
  });

  it("the comparison reads every company, for a valid month only", async () => {
    expect((await getOverview(get("/overview?month=2026-13"))).status).toBe(400);
    noDataTouched();
    h.data.listPnlCompanies.mockResolvedValue([{ id: "c-1", nameHe: "א" }, { id: "c-2", nameHe: "ב" }]);
    const body = await json(await getOverview(get("/overview?month=2026-11")));
    expect(body.data?.companies).toEqual([{ id: "c-1", name: "א", hasData: true }, { id: "c-2", name: "ב", hasData: true }]);
    expect(h.data.loadReportSource.mock.calls).toEqual([["c-1", ["2026-11"]], ["c-2", ["2026-11"]]]);
  });

  it("the company list is closed without the module", async () => {
    h.rights = { view: false, edit: false };
    expect((await listCompanies(get("/companies"))).status).toBe(403);
    noDataTouched();
  });

  it("the sidebar can ask what it may show, and a refusal is an answer, not an error", async () => {
    h.rights = { view: false, edit: false };
    const res = await getAccess(get("/access"));
    expect(res.status).toBe(200);
    expect((await json(res)).data).toEqual({ view: false, edit: false });
  });
});

describe("P&L routes: which company they accept", () => {
  it.each(reads)("%s: 404 for a company with no P&L report", async (_name, call) => {
    expect((await call("other")).status).toBe(404);
    expect(h.data.loadReportSource).not.toHaveBeenCalled();
    expect(h.data.loadMovements).not.toHaveBeenCalled();
    expect(h.data.loadPnlSettings).not.toHaveBeenCalled();
  });

  it("settings: 404 for a company with no P&L report, and nothing is saved", async () => {
    const res = await patchSettings(send("PATCH", "/x", { sortCode: 745, sectionId: "rent" }), ctx("other"));
    expect(res.status).toBe(404);
    expect(h.data.saveSortCodeSection).not.toHaveBeenCalled();
  });
});

describe("company list", () => {
  it("tells the screen the companies, the month to open on, and whether it may edit", async () => {
    vi.useFakeTimers({ now: new Date(Date.UTC(2026, 11, 31, 22, 30)) }); // already January 1st in Israel
    h.rights = { view: true, edit: false };
    h.data.listPnlCompanies.mockResolvedValue([{ id: "c-1" }]);
    const res = await listCompanies(get("/companies"));
    vi.useRealTimers();
    expect((await json(res)).data).toEqual({ companies: [{ id: "c-1" }], defaultMonth: "2026-12", canEdit: false });
  });
});

describe("report", () => {
  it("builds the report of the asked month and loads only the months it shows", async () => {
    const res = await getReport(get("/companies/c-1/report?month=2026-11"), ctx());
    expect(res.status).toBe(200);
    expect((await json(res)).data).toMatchObject({ month: "2026-11", view: { span: "4", lastYear: true, ytd: true } });
    const months = h.data.loadReportSource.mock.calls[0][1] as string[];
    // Four months, the year before each of them, and nothing else.
    expect(months).toHaveLength(16);
    expect([...months].sort()).toEqual(Array.from({ length: 16 }, (_, i) => addMonths("2025-08", i)));
  });

  it.each(["", "?month=2026-13", "?month=11/2026", "?month=2026-11&span=5", "?month=2026-11&ytd=yes"])("rejects %s", async (query) => {
    expect((await getReport(get(`/companies/c-1/report${query}`), ctx())).status).toBe(400);
    expect(h.data.loadReportSource).not.toHaveBeenCalled();
  });

  it("hides a server error behind a Hebrew message with a request id", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    h.data.loadReportSource.mockRejectedValue(new Error("select secret"));
    const res = await getReport(get("/companies/c-1/report?month=2026-11"), ctx());
    expect(res.status).toBe(500);
    expect(JSON.stringify(await json(res))).not.toContain("secret");
    log.mockRestore();
  });
});

describe("movements", () => {
  const call = (query: string) => getMovements(get(`/companies/c-1/movements?${query}`), ctx());

  it("reads one account over the months of the clicked column", async () => {
    expect((await call("accountKey=a&from=2026-01&to=2026-11")).status).toBe(200);
    expect(h.data.loadMovements).toHaveBeenCalledWith("c-1", ["a"], { from: "2026-01", to: "2026-11" });
  });

  it("reads every account of a section of this company", async () => {
    h.data.sectionAccountKeys.mockResolvedValue(["a", "b"]);
    expect((await call("sectionId=rent&from=2026-11&to=2026-11")).status).toBe(200);
    expect(h.data.sectionAccountKeys).toHaveBeenCalledWith("c-1", "rent");
    expect(h.data.loadMovements).toHaveBeenCalledWith("c-1", ["a", "b"], { from: "2026-11", to: "2026-11" });
  });

  it.each([
    "from=2026-11&to=2026-11",
    "accountKey=a&sectionId=rent&from=2026-11&to=2026-11",
    "accountKey=a&from=2026-11&to=2026-10",
    "accountKey=a&from=2025-01&to=2026-11",
  ])("rejects %s", async (query) => {
    expect((await call(query)).status).toBe(400);
    expect(h.data.loadMovements).not.toHaveBeenCalled();
  });
});

describe("export", () => {
  it("returns an Excel file whose name keeps the Hebrew company name", async () => {
    const res = await exportReport(get("/companies/c-1/export?month=2026-11"), ctx());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("spreadsheetml");
    expect(decodeURIComponent(res.headers.get("content-disposition") ?? "")).toContain("מסעדה");
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  });
});

describe("refresh", () => {
  const call = (body: unknown = { month: "2026-11" }) => postRefresh(send("POST", "/companies/c-1/refresh", body), ctx());

  it("refreshes the report month's year for this company only", async () => {
    expect((await call()).status).toBe(200);
    expect(h.refreshCompany).toHaveBeenCalledWith(h.data.pnlRefreshStore, { companyId: "c-1", year: 2026, userId: "u-1" });
  });

  it.each([
    [{ kind: "busy" }, 409],
    [{ kind: "not_found" }, 404],
    [{ kind: "failed", message: "המשיכה נכשלה" }, 502],
  ])("%o → %i with a Hebrew message", async (result, status) => {
    h.refreshCompany.mockResolvedValue(result);
    const res = await call();
    expect(res.status).toBe(status);
    expect((await json(res)).error).toMatch(/[א-ת]/);
  });

  it("rejects a body without a valid month", async () => {
    expect((await call({ month: "2026" })).status).toBe(400);
    expect(h.refreshCompany).not.toHaveBeenCalled();
  });
});

describe("cells", () => {
  const call = (body: unknown, id?: string) => putCell(send("PUT", "/companies/c-1/cells", body), ctx(id));

  it("saves a manual amount for this company, by this user", async () => {
    expect((await call(cellBody)).status).toBe(200);
    expect(h.data.saveCell).toHaveBeenCalledWith("c-1", { ...cellBody, problem: false, note: "מים בממוצע" }, "u-1");
  });

  it("marks an amount not OK, but never OK and not OK at once", async () => {
    const body = { ...cellBody, manualAmount: null };
    expect((await putCell(send("PUT", "/companies/c-1/cells", { ...body, problem: true }), ctx())).status).toBe(200);
    expect((await putCell(send("PUT", "/companies/c-1/cells", { ...body, checked: true, problem: true }), ctx())).status).toBe(400);
  });

  it("404 for another company or an unknown account", async () => {
    expect((await call(cellBody, "other")).status).toBe(404);
    expect(h.data.saveCell).not.toHaveBeenCalled();
    h.data.saveCell.mockResolvedValue(false);
    expect((await call(cellBody)).status).toBe(404);
  });

  it.each([{ manualAmount: "3500" }, { manualAmount: 1e12 }, { month: "2026-13" }, { note: "א".repeat(301) }, { ledgerAmount: 5 }])(
    "rejects %o",
    async (over) => {
      expect((await call({ ...cellBody, ...over })).status).toBe(400);
      expect(h.data.saveCell).not.toHaveBeenCalled();
    }
  );
});

describe("checked in outside software", () => {
  const body = { sectionId: "food", month: "2026-11", checked: true };
  it("saves the tick for this company, by this user", async () => {
    expect((await putOutsideCheck(send("PUT", "/companies/x/outside-check", body), ctx())).status).toBe(200);
    expect(h.data.saveOutsideCheck).toHaveBeenCalledWith("c-1", body, "u-1");
  });

  it.each([{ ...body, sectionId: "rent" }, { ...body, month: "2026-13" }, { ...body, checked: "yes" }])("rejects %j", async (bad) => {
    expect((await putOutsideCheck(send("PUT", "/companies/x/outside-check", bad), ctx())).status).toBe(400);
    expect(h.data.saveOutsideCheck).not.toHaveBeenCalled();
  });

  it("comes with the report of the same month", async () => {
    h.data.listOutsideChecks.mockResolvedValue(["labor"]);
    const res = await getReport(get("/companies/x/report?month=2026-11"), ctx());
    expect((await json(res)).data?.outsideChecks).toEqual(["labor"]);
    expect(h.data.listOutsideChecks).toHaveBeenCalledWith("c-1", "2026-11");
  });
});

describe("income against Tabit", () => {
  const load = async () => (await json(await getReport(get("/companies/c-1/report?month=2026-11"), ctx()))).data?.revenueCheck;

  it("comes with the report, for the same company and month", async () => {
    h.revenue.loadRevenueCheckSource.mockResolvedValue({
      incomeAccounts: ["הכנסות"],
      restaurants: [{ name: "דוגמה", turnover: { receipts: 3540, tips: 0, vatFactor: 1.18 } }],
      documents: [],
    });
    expect(await load()).toMatchObject({ ledger: 1000, gap: -2000, isOff: true });
    expect(h.revenue.loadRevenueCheckSource).toHaveBeenCalledWith("c-1", "2026-11");
  });

  it("counts a manual amount, so a correction closes the gap", async () => {
    h.data.loadReportSource.mockResolvedValue({
      ...source,
      settings: [{ accountKey: "הכנסות", month: "2026-11", manualAmount: 3000, checked: false, problem: false, note: null, ledgerAmount: 1000 }],
    });
    h.revenue.loadRevenueCheckSource.mockResolvedValue({
      incomeAccounts: ["הכנסות"],
      restaurants: [{ name: "דוגמה", turnover: { receipts: 3540, tips: 0, vatFactor: 1.18 } }],
      documents: [],
    });
    expect(await load()).toMatchObject({ gap: 0, isOff: false });
  });

  it("is null for a company with no restaurant linked", async () => {
    expect(await load()).toBeNull();
  });
});

describe("settings", () => {
  const patch = (body: unknown) => patchSettings(send("PATCH", "/companies/c-1/settings", body), ctx());

  it("assigns a sort code to a section", async () => {
    expect((await patch({ sortCode: 745, sectionId: "rent" })).status).toBe(200);
    expect(h.data.saveSortCodeSection).toHaveBeenCalledWith("c-1", { sortCode: 745, sectionId: "rent" }, "u-1");
  });

  it("names an account, and an empty name returns it to Hashavshevet's", async () => {
    await patch({ accountKey: "ניהול", displayName: "  דמי ניהול ", sectionId: null });
    await patch({ accountKey: "ניהול", displayName: "", sectionId: "rent" });
    expect(h.data.saveAccountSetting.mock.calls.map((c) => c[1])).toEqual([
      { accountKey: "ניהול", displayName: "דמי ניהול", sectionId: null },
      { accountKey: "ניהול", displayName: null, sectionId: "rent" },
    ]);
  });

  it("sets a section's target, and null removes it", async () => {
    expect((await patch({ sectionId: "food", maxShare: 0.31 })).status).toBe(200);
    expect((await patch({ sectionId: "food", maxShare: null })).status).toBe(200);
    expect(h.data.saveSectionTarget.mock.calls).toEqual([
      ["c-1", { sectionId: "food", maxShare: 0.31 }, "u-1"],
      ["c-1", { sectionId: "food", maxShare: null }, "u-1"],
    ]);
  });

  it.each([0, 31, -0.1, "0.31"])("rejects a target of %o", async (maxShare) => {
    expect((await patch({ sectionId: "food", maxShare })).status).toBe(400);
    expect(h.data.saveSectionTarget).not.toHaveBeenCalled();
  });

  it("saves a lease's terms, and null removes them", async () => {
    expect((await patch(rentBody)).status).toBe(200);
    expect((await patch({ ...rentBody, parts: null })).status).toBe(200);
    expect(h.data.saveRentRule.mock.calls).toEqual([["c-1", rentBody, "u-1"], ["c-1", { ...rentBody, parts: null }, "u-1"]]);
    expect(h.data.saveAccountSetting).not.toHaveBeenCalled();
    h.data.saveRentRule.mockResolvedValue(false);
    expect((await patch(rentBody)).status).toBe(404);
  });

  it.each([
    { parts: [] },
    { parts: [{ kind: "percent", share: 3, base: null }] },
    { parts: [{ kind: "percent", share: 0.03, base: [] }] },
    { parts: [{ kind: "fixed", amount: -5 }] },
    { parts: [{ kind: "fixed", amount: 5, share: 0.03 }] },
    { fromMonth: "2026-13" },
  ])("rejects lease terms with %o", async (over) => {
    expect((await patch({ ...rentBody, ...over })).status).toBe(400);
    expect(h.data.saveRentRule).not.toHaveBeenCalled();
  });

  it("404 for an account or section that does not exist", async () => {
    h.data.saveAccountSetting.mockResolvedValue(false);
    expect((await patch({ accountKey: "אין", displayName: "x", sectionId: null })).status).toBe(404);
  });

  it.each([{}, { sortCode: "745", sectionId: "rent" }, { accountKey: "a" }, { sortCode: 745, sectionId: "rent", accountKey: "a" }])(
    "rejects %o",
    async (body) => {
      expect((await patch(body)).status).toBe(400);
      expect(h.data.saveSortCodeSection).not.toHaveBeenCalled();
      expect(h.data.saveAccountSetting).not.toHaveBeenCalled();
    }
  );
});
