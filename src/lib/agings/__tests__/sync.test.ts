import { describe, expect, it, vi } from "vitest";

import { agingCopy } from "@/lib/agings/copy";
import { syncAgings, type AgingSyncStore } from "@/lib/agings/sync";
import type { AgingBalance } from "@/lib/agings/types";
import type { ReportDefinition, ReportOutcome } from "@/lib/hconnect-reports";

const def = (name: string): ReportDefinition => ({ encryptReportData: name, paramsData: [] });
const companies = [
  { companyId: "a", fileName: "file-a", nameHe: "אלפא", sortCode: 200 },
  { companyId: "b", fileName: "file-b", nameHe: "ביתא", sortCode: 200 },
];
const date = (d: string) => `${d}T00:00:00.000Z`;
const rowsOf: Record<string, unknown[]> = {
  aging: [{ " חשבון": "20", תאריך: date("2026-10-01"), "סכום פתוח": 900, "אסמ-1": 7 }],
  trial_balance: [{ "קוד מיון": 200, "מפתח חשבון": "20", "שם החשבון": "ספק לדוגמה", יתרה: 900 }],
  ledger: [
    { "מפתח חשבון": "20", "שם חשבון": "ספק לדוגמה", תאריך: date("2026-12-02"), "תאריך ערך": date("2026-12-02"), "סכום שקל": 400 },
    { "מפתח חשבון": "20", "שם חשבון": "ספק לדוגמה", תאריך: date("2026-12-03"), "תאריך ערך": date("2026-12-03"), "סכום שקל": -50 },
  ],
};

function fakeStore(over: Partial<AgingSyncStore> = {}) {
  const saved: Record<string, readonly AgingBalance[]> = {};
  const failed: Record<string, string> = {};
  const store: AgingSyncStore = {
    getReport: async (code) => def(code),
    listCompanies: async () => companies,
    replaceBalances: async (_kind, id, rows) => {
      saved[id] = rows;
    },
    markFailed: async (_kind, id, message) => {
      failed[id] = message;
    },
    ...over,
  };
  return { store, saved, failed };
}
const ok = vi.fn(async (_c: string, d: ReportDefinition): Promise<ReportOutcome> => ({ kind: "ok", rows: rowsOf[d.encryptReportData] }));
const today = "2026-12-31";

describe("syncAgings", () => {
  it("joins the balance, the account's name and the recent invoices", async () => {
    const { store, saved } = fakeStore();
    await syncAgings("suppliers", store, { today, run: ok, companyId: "a" });
    expect(saved).toEqual({
      a: [
        {
          companyId: "a",
          accountKey: "20",
          accountName: "ספק לדוגמה",
          openAmount: -900,
          oldestOpenDate: "2026-10-01",
          oldestReference: "7",
          recentCredits: { "2026-12": 400 },
        },
      ],
    });
    const ledger = ok.mock.calls.find(([, d]) => d.encryptReportData === "ledger") as unknown as [string, unknown, Record<string, string>];
    expect(ledger[2]).toMatchObject({ __MUSTACH_P0__: "200", __MUSTACH_P1__: "200", __MUSTACH_P6__: "10/01/2026" });
  });

  it("counts payments with a future value date, and touches only end dates the report has", async () => {
    const aging: ReportDefinition = {
      encryptReportData: "aging",
      paramsData: [
        { p_name: "__MUSTACH_P5__", defVal: "12/31/2026" },
        { p_name: "__MUSTACH_P7__", defVal: "" },
      ],
    };
    const { store } = fakeStore({ getReport: async (code) => (code === "aging" ? aging : def(code)) });
    const overridesOf = async (kind: "suppliers" | "customers") => {
      ok.mockClear();
      await syncAgings(kind, store, { today, run: ok, companyId: "a" });
      return (ok.mock.calls.find(([, d]) => d.encryptReportData === "aging") as unknown as [string, unknown, Record<string, string>])[2];
    };
    const suppliers = await overridesOf("suppliers");
    expect(suppliers.__MUSTACH_P5__).toBe("12/31/2027");
    expect(suppliers).not.toHaveProperty("__MUSTACH_P7__");
    expect(await overridesOf("customers")).not.toHaveProperty("__MUSTACH_P5__");
  });

  it("reads no ledger for customers, and shows the key when names are unavailable", async () => {
    const { store, saved } = fakeStore();
    const run = vi.fn(async (c: string, d: ReportDefinition): Promise<ReportOutcome> =>
      d.encryptReportData === "trial_balance" ? { kind: "error", message: "x" } : ok(c, d)
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await syncAgings("customers", store, { today, run, companyId: "a" });
    expect(saved.a[0]).toMatchObject({ accountName: "20", recentCredits: null });
    expect(run.mock.calls.some(([, d]) => d.encryptReportData === "ledger")).toBe(false);
  });

  it("keeps one company's failure from stopping the next, and never overwrites its snapshot", async () => {
    const { store, saved, failed } = fakeStore();
    const run = async (c: string, d: ReportDefinition): Promise<ReportOutcome> => (c === "file-a" ? { kind: "no_permission" } : ok(c, d));
    const results = await syncAgings("suppliers", store, { today, run });
    expect(results.map((r) => r.kind)).toEqual(["failed", "ok"]);
    expect(failed).toEqual({ a: agingCopy.noPermission });
    expect(Object.keys(saved)).toEqual(["b"]);
  });

  it("fails a supplier company whose ledger is missing, rather than calling everything late", async () => {
    const { store, saved, failed } = fakeStore();
    const run = async (c: string, d: ReportDefinition): Promise<ReportOutcome> =>
      d.encryptReportData === "ledger" ? { kind: "error", message: "timeout" } : ok(c, d);
    await syncAgings("suppliers", store, { today, run, companyId: "a" });
    expect(saved).toEqual({});
    expect(failed.a).toContain("timeout");
  });

  it("starts no company once the time is up", async () => {
    const { store, failed } = fakeStore();
    let clock = 0;
    const now = () => new Date((clock += 1000));
    const results = await syncAgings("customers", store, { today, run: ok, now, budgetMs: 2500 });
    expect(results.map((r) => r.kind)).toEqual(["ok", "failed"]);
    expect(failed.b).toBe(agingCopy.outOfTime);
  });
});
