import { describe, expect, it, vi } from "vitest";

import type { ReportDefinition, ReportOutcome } from "@/lib/hconnect-reports";
import { balanceOverrides, findBalanceGaps, ledgerOverrides } from "@/lib/pnl/hashavshevet-pull";
import { parseLedgerRows, parseTrialBalanceRows } from "@/lib/pnl/parse-reports";
import { refreshCompany, type PnlRefreshStore, type RefreshPayload } from "@/lib/pnl/refresh";

import { balanceRow, ledgerRow } from "./fixtures";

const LEDGER: ReportDefinition = { encryptReportData: "ledger", paramsData: [] };
const BALANCE: ReportDefinition = { encryptReportData: "balance", paramsData: [] };
const P = (n: number) => `__MUSTACH_P${n}__`;

describe("report parameters", () => {
  it("asks for P&L accounts by value date and opens the document date, whose default ends in 2021", () => {
    expect(balanceOverrides("2025-01-01", "2025-12-31")).toEqual({
      [P(0)]: "700",
      [P(1)]: "999",
      [P(4)]: "01/01/1970",
      [P(5)]: "12/31/2194",
      [P(6)]: "01/01/2025",
      [P(7)]: "12/31/2025",
    });
  });

  it("opens the ledger's counter-account range, whose default end is empty", () => {
    expect(ledgerOverrides("2026-01-01", "2026-12-31")).toMatchObject({ [P(6)]: "01/01/2026", [P(9)]: "ת".repeat(15) });
  });
});

describe("findBalanceGaps", () => {
  const gaps = (ledger: Record<string, unknown>[], balance: Record<string, unknown>[]) =>
    findBalanceGaps(parseLedgerRows(ledger), parseTrialBalanceRows(balance));

  it("is empty when every account's movements add up to its balance", () => {
    const rows = [0.1, 0.2, 0.3].map((amount) => ledgerRow({ key: "גז", valueDate: "2026-01-05", amount }));
    expect(gaps(rows, [balanceRow("גז", 735, 0.6)])).toEqual([]);
  });

  it("finds an account whose movements are missing from the ledger", () => {
    expect(gaps([], [balanceRow("גז", 735, -50)])).toEqual([{ accountKey: "גז", ledger: 0, balance: -50 }]);
  });

  it("counts the closing entry, so a closed account absent from the balance is whole", () => {
    const rows = [
      ledgerRow({ key: "גז", valueDate: "2025-03-01", amount: -50 }),
      ledgerRow({ key: "גז", valueDate: "2025-12-31", amount: 50, details: "יתרת סגירה" }),
    ];
    expect(gaps(rows, [])).toEqual([]);
  });

  it("finds an account missing from the balance that does not net to zero", () => {
    expect(gaps([ledgerRow({ key: "גז", valueDate: "2026-03-01", amount: -50 })], [])).toHaveLength(1);
  });
});

/** Answers each call from a table of year → report rows; records the order of calls. */
function hashavshevet(data: {
  ledger: Record<string, Record<string, unknown>[]>;
  balance: Record<string, Record<string, unknown>[]>;
}) {
  const calls: string[] = [];
  const run = vi.fn(async (_company: string, def: ReportDefinition, o: Readonly<Record<string, string>>): Promise<ReportOutcome> => {
    const isLedger = def.encryptReportData === "ledger";
    const period = `${o[P(6)]}-${o[P(7)]}`;
    calls.push(`${def.encryptReportData} ${period}`);
    return { kind: "ok", rows: (isLedger ? data.ledger : data.balance)[period] ?? [] };
  });
  return { run, calls };
}

function fakeStore(over: Partial<PnlRefreshStore> = {}) {
  const saved: RefreshPayload[] = [];
  const failed: string[] = [];
  const store: PnlRefreshStore = {
    getReport: async (code) => (code === "ledger" ? LEDGER : BALANCE),
    getCompany: async (id) => ({ id, fileName: "demo", nameHe: "מסעדה לדוגמה" }),
    startRefresh: async () => "r-1",
    knownAccounts: async () => new Map(),
    mappedSortCodes: async () => new Set([700, 735]),
    saveRefresh: async (payload) => {
      saved.push(payload);
    },
    failRefresh: async (_id, message) => {
      failed.push(message);
    },
    ...over,
  };
  return { store, saved, failed };
}

const Y25 = "01/01/2025-12/31/2025";
const Y26 = "01/01/2026-12/31/2026";
const PRE_CLOSING = "01/01/2025-12/30/2025";

const openAndClosedYear = {
  ledger: {
    [Y26]: [
      ledgerRow({ key: "הכנסות", valueDate: "2026-11-30", amount: 1000 }),
      ledgerRow({ key: "גז", valueDate: "2026-11-30", amount: -40 }),
    ],
    [Y25]: [
      ledgerRow({ key: "הכנסות", valueDate: "2025-11-30", amount: 900 }),
      ledgerRow({ key: "הכנסות", valueDate: "2025-12-31", amount: -900, details: "יתרת סגירה" }),
      ledgerRow({ key: "ישן", name: "ספק ישן", valueDate: "2025-02-28", amount: -70 }),
      ledgerRow({ key: "ישן", name: "ספק ישן", valueDate: "2025-12-31", amount: 70, details: "יתרת סגירה" }),
      ledgerRow({ key: "פחת", name: "הוצאות פחת", valueDate: "2025-12-31", amount: -5 }),
      ledgerRow({ key: "פחת", name: "הוצאות פחת", valueDate: "2025-12-31", amount: 5, details: "יתרת סגירה" }),
    ],
  },
  balance: {
    [Y26]: [balanceRow("הכנסות", 700, 1000), balanceRow("גז", 735, -40)],
    [Y25]: [],
    [PRE_CLOSING]: [balanceRow("הכנסות", 700, 900), balanceRow("ישן", 710, -70, "ספק ישן")],
  },
};

const refresh = (store: PnlRefreshStore, run: ReturnType<typeof hashavshevet>["run"]) =>
  refreshCompany(store, { companyId: "c-1", year: 2026, userId: "u-1", run });

describe("refreshCompany", () => {
  it("pulls the report year and the year before, and an extra balance only for the closed year", async () => {
    const { run, calls } = hashavshevet(openAndClosedYear);
    await refresh(fakeStore().store, run);
    expect(calls).toEqual([`balance ${Y26}`, `ledger ${Y26}`, `balance ${Y25}`, `ledger ${Y25}`, `balance ${PRE_CLOSING}`]);
  });

  it("saves the movements of both years without the closing entries", async () => {
    const { run } = hashavshevet(openAndClosedYear);
    const { store, saved } = fakeStore();
    const result = await refresh(store, run);
    expect(result).toMatchObject({ kind: "ok", movements: 5 });
    expect(saved[0].years).toEqual([2025, 2026]);
    expect(saved[0].movements.map((m) => [m.accountKey, m.month, m.amount])).toEqual([
      ["הכנסות", "2026-11", 1000],
      ["גז", "2026-11", -40],
      ["הכנסות", "2025-11", 900],
      ["ישן", "2025-02", -70],
      ["פחת", "2025-12", -5],
    ]);
  });

  it("takes a closed account's sort code from the balance before closing, and leaves it empty when nothing knows it", async () => {
    const { run } = hashavshevet(openAndClosedYear);
    const { store, saved } = fakeStore();
    await refresh(store, run);
    expect(saved[0].accounts).toEqual([
      { accountKey: "הכנסות", name: "חשבון הכנסות", sortCode: 700 },
      { accountKey: "גז", name: "חשבון גז", sortCode: 735 },
      { accountKey: "ישן", name: "ספק ישן", sortCode: 710 },
      { accountKey: "פחת", name: "הוצאות פחת", sortCode: null },
    ]);
  });

  it("reports new accounts, accounts that changed sort code, and what still has no section", async () => {
    const { run } = hashavshevet(openAndClosedYear);
    const { store, saved } = fakeStore({
      knownAccounts: async () => new Map<string, number | null>([["הכנסות", 700], ["גז", 740], ["פחת", null]]),
    });
    await refresh(store, run);
    expect(saved[0].summary).toEqual({
      newAccounts: [{ accountKey: "ישן", name: "ספק ישן" }],
      movedAccounts: [{ accountKey: "גז", name: "חשבון גז", from: 740, to: 735 }],
      unmappedSortCodes: [710],
      accountsWithoutSortCode: [{ accountKey: "פחת", name: "הוצאות פחת" }],
    });
  });

  it("does not call every account new on a company's first refresh", async () => {
    const { run } = hashavshevet(openAndClosedYear);
    const { store, saved } = fakeStore();
    await refresh(store, run);
    expect(saved[0].summary.newAccounts).toEqual([]);
  });

  it("keeps a sort code we already know when this pull cannot tell it", async () => {
    const { run } = hashavshevet(openAndClosedYear);
    const { store, saved } = fakeStore({ knownAccounts: async () => new Map([["פחת", 900]]) });
    await refresh(store, run);
    expect(saved[0].accounts.find((a) => a.accountKey === "פחת")?.sortCode).toBe(900);
  });

  it("saves nothing when the ledger does not add up to the balance", async () => {
    const { run } = hashavshevet({ ...openAndClosedYear, balance: { ...openAndClosedYear.balance, [Y26]: [balanceRow("הכנסות", 700, 1000), balanceRow("גז", 735, -41)] } });
    const { store, saved, failed } = fakeStore();
    const result = await refresh(store, run);
    expect(result).toMatchObject({ kind: "failed", message: expect.stringMatching(/גז/) });
    expect(saved).toEqual([]);
    expect(failed).toHaveLength(1);
  });

  it("refuses an empty report year, so a bad pull never wipes good data", async () => {
    const { run } = hashavshevet({ ledger: {}, balance: {} });
    const { store, saved } = fakeStore();
    expect((await refresh(store, run)).kind).toBe("failed");
    expect(saved).toEqual([]);
  });

  it("keeps the old data and explains a missing reports permission", async () => {
    const { store, saved, failed } = fakeStore();
    const result = await refresh(store, vi.fn(async (): Promise<ReportOutcome> => ({ kind: "no_permission" })));
    expect(result).toMatchObject({ kind: "failed", message: expect.stringContaining("H-Connect") });
    expect(saved).toEqual([]);
    expect(failed[0]).toContain("H-Connect");
  });

  it("does not start while another refresh of the company is running", async () => {
    const { run } = hashavshevet(openAndClosedYear);
    const result = await refresh(fakeStore({ startRefresh: async () => null }).store, run);
    expect(result.kind).toBe("busy");
    expect(run).not.toHaveBeenCalled();
  });

  it("returns not_found for a company that has no P&L", async () => {
    const { run } = hashavshevet(openAndClosedYear);
    expect((await refresh(fakeStore({ getCompany: async () => null }).store, run)).kind).toBe("not_found");
    expect(run).not.toHaveBeenCalled();
  });

  it("fails before calling Hashavshevet when a report definition was never loaded", async () => {
    const { run } = hashavshevet(openAndClosedYear);
    const { store, failed } = fakeStore({ getReport: async () => null });
    expect((await refresh(store, run)).kind).toBe("failed");
    expect(run).not.toHaveBeenCalled();
    expect(failed).toHaveLength(1);
  });

  it("releases the lock and reports a save error without leaking its text", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { run } = hashavshevet(openAndClosedYear);
    const { store, failed } = fakeStore({
      saveRefresh: async () => {
        throw new Error("insert into pnl_movement values ('secret')");
      },
    });
    const result = await refresh(store, run);
    expect(result).toMatchObject({ kind: "failed" });
    expect(failed[0]).not.toContain("secret");
    expect(JSON.stringify(error.mock.calls)).not.toContain("secret");
    error.mockRestore();
  });
});
