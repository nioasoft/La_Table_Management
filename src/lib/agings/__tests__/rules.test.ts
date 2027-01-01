import { describe, expect, it } from "vitest";

import {
  buildParties,
  guessClient,
  planCustomer,
  selectHandovers,
  type ClientCard,
  type CustomerParty,
  type ReminderHistory,
} from "@/lib/agings/customers";
import { buildPairs, guessCounterCompany, normalizeCompanyName, type MappedAccount } from "@/lib/agings/intercompany";
import { dueDateByTerms, firstCustomerReminder, parsePaymentTerms } from "@/lib/agings/payment-terms";
import { isReportDue } from "@/lib/agings/report-schedule";
import { classifySupplier, creditsByMonth, supplierCutoff } from "@/lib/agings/suppliers";
import type { AgingBalance, AgingCompany } from "@/lib/agings/types";
import { isIsraelWorkdayIso } from "@/lib/debt-aging/schedule";
import type { LedgerMovement } from "@/lib/pnl/parse-reports";

const weekday = (iso: string) => isIsraelWorkdayIso(iso);
const balance = (over: Partial<AgingBalance> = {}): AgingBalance => ({
  companyId: "a",
  accountKey: "1001",
  accountName: "חשבון לדוגמה",
  openAmount: 500,
  oldestOpenDate: "2026-10-15",
  oldestReference: null,
  recentCredits: null,
  ...over,
});
const company = (companyId: string, nameHe: string): AgingCompany => ({
  companyId,
  nameHe,
  sendingEnabled: false,
  reportEmail: null,
  syncedAt: null,
  syncError: null,
});

describe("payment terms", () => {
  it.each([
    ["שוטף + 30", 30],
    ["שוטף+60", 60],
    ["שוטף", 0],
    ["שוטף פלוס 45 יום", 45],
    ["ש+30", 30],
    ["90", 90],
    ["שוטף + 30 + 15", null],
    ["לפי הסכם", null],
    ["", null],
    [null, null],
  ])("reads %j as %j", (text, days) => expect(parsePaymentTerms(text)).toBe(days));

  it("counts whole months to the month end, and other numbers in days", () => {
    expect(dueDateByTerms("2026-09-30", 30)).toBe("2026-10-31");
    expect(dueDateByTerms("2026-12-05", 60)).toBe("2027-02-28");
    expect(dueDateByTerms("2026-12-05", 0)).toBe("2026-12-31");
    expect(dueDateByTerms("2026-11-05", 45)).toBe("2027-01-14");
  });

  it("emails two days after the due date", () => {
    expect(firstCustomerReminder("2026-11-20", 30)).toBe("2027-01-02");
  });
});

describe("suppliers", () => {
  it("moves the cutoff only after the payment day", () => {
    expect(supplierCutoff("2026-12-31", "after_payment_day", 5)).toBe("2026-11-01");
    expect(supplierCutoff("2027-01-05", "after_payment_day", 5)).toBe("2026-11-01");
    expect(supplierCutoff("2027-01-06", "after_payment_day", 5)).toBe("2026-12-01");
    expect(supplierCutoff("2027-01-01", "previous_month", 5)).toBe("2027-01-01");
  });

  const cutoff = "2026-12-01";
  it("always reports money paid with no invoice", () => {
    expect(classifySupplier(balance({ openAmount: 300, oldestOpenDate: "2026-12-30" }), cutoff)).toMatchObject({
      status: "paid_no_invoice",
      reportedAmount: 300,
    });
  });

  it("reports only the part of the balance older than the cutoff", () => {
    const row = balance({ openAmount: -1000, recentCredits: { "2026-11": 400, "2026-12": 700 } });
    expect(classifySupplier(row, cutoff)).toMatchObject({ status: "late", reportedAmount: 300 });
  });

  it("does not call a debt late when this month's invoices explain all of it", () => {
    const recentCredits = { "2026-12": 1000 };
    expect(classifySupplier(balance({ openAmount: -1000, oldestOpenDate: "2026-12-10", recentCredits }), cutoff).status).toBe("current");
    expect(classifySupplier(balance({ openAmount: -1000, oldestOpenDate: "2025-03-10", recentCredits }), cutoff).status).toBe("check_matching");
  });

  it("adds up invoices by value month and ignores payments", () => {
    const m = (month: string, amount: number) => ({ accountKey: "1", month, amount }) as LedgerMovement;
    expect(creditsByMonth([m("2026-12", 10.1), m("2026-12", 20.2), m("2026-12", -500), m("2026-11", 5)]).get("1")).toEqual({
      "2026-12": 30.3,
      "2026-11": 5,
    });
  });
});

describe("intercompany", () => {
  const companies = [company("a", 'אלפא בע"מ'), company("b", "ביתא"), company("c", "גמא")];
  const today = "2026-12-31";
  const all = new Set(["a", "b", "c"]);
  const acc = (companyId: string, counterCompanyId: string | null, openAmount: number, oldestOpenDate = "2026-12-20"): MappedAccount => ({
    ...balance({ companyId, openAmount, oldestOpenDate, accountKey: `${companyId}${counterCompanyId}` }),
    companyName: companyId,
    counterCompanyId,
    guessed: false,
  });
  const only = (accounts: MappedAccount[], synced = all) => buildPairs(accounts, companies, synced, today)[0];

  it("is fine when the two books mirror each other and the balance is recent", () => {
    expect(only([acc("a", "b", 700), acc("b", "a", -700)])).toMatchObject({ status: "ok", difference: 0, daysOpen: 0 });
  });

  it("reports a matching balance only 35 days after the end of the invoice's month", () => {
    const november = [acc("a", "b", 700, "2026-11-03"), acc("b", "a", -700)];
    expect(buildPairs(november, companies, all, "2027-01-04")[0]).toMatchObject({ status: "ok", daysOpen: 35 });
    expect(buildPairs(november, companies, all, "2027-01-05")[0]).toMatchObject({ status: "overdue", daysOpen: 36 });
  });

  it("always reports a difference, also when the other side has no balance at all", () => {
    expect(only([acc("a", "b", 700), acc("b", "a", -650)])).toMatchObject({ status: "mismatch", difference: 50 });
    expect(only([acc("a", "b", 700)])).toMatchObject({ status: "mismatch", difference: 700 });
    expect(only([acc("a", "b", 700), acc("b", "a", 700)])).toMatchObject({ status: "mismatch", difference: 1400 });
  });

  it("does not compare with a company that was not pulled today, and skips unmapped accounts", () => {
    expect(only([acc("a", "b", 700)], new Set(["a"])).status).toBe("unverified");
    expect(buildPairs([acc("a", null, 700)], companies, all, today)).toEqual([]);
  });

  it("recognises a company by its exact name only", () => {
    expect(normalizeCompanyName("אלפא בע״מ")).toBe("אלפא");
    expect(guessCounterCompany(balance({ companyId: "b", accountName: "אלפא בע״מ" }), companies)).toBe("a");
    expect(guessCounterCompany(balance({ companyId: "a", accountName: "אלפא" }), companies)).toBeNull();
    expect(guessCounterCompany(balance({ companyId: "b", accountName: "אלפא הלוואות" }), companies)).toBeNull();
  });
});

describe("customers", () => {
  const card = (over: Partial<ClientCard> = {}): ClientCard => ({
    id: "c1",
    name: "לקוח",
    email: "orders@example.com",
    contactName: "דנה",
    hashavshevetCode: "1001",
    hashavshevetName: null,
    hashavshevetByBrand: null,
    paymentTerms: null,
    paymentEmail: null,
    termsDays: null,
    paused: false,
    ...over,
  });
  const today = "2026-12-31"; // Thursday
  const row = (over: Partial<AgingBalance> = {}, sendingEnabled = true) => ({
    ...balance({ oldestOpenDate: "2026-09-10", ...over }),
    companyName: "חברה",
    sendingEnabled,
    syncedOn: today,
  });
  const none: ReminderHistory = { lastSent: new Map(), sentByDebt: new Map() };
  const plan = (party: CustomerParty, history = none, day = today) => planCustomer(party, history, day, weekday);

  it("joins a card's accounts across companies, and keeps an unknown account on its own", () => {
    const parties = buildParties(
      [row(), row({ companyId: "b", accountKey: "לקוח" }), row({ accountKey: "9", accountName: "זר" }), row({ accountKey: "8", openAmount: -50 })],
      [card()],
      []
    );
    expect(parties.map((p) => [p.partyKey, p.lines.length])).toEqual([
      ["client:c1", 2],
      ["account:a:9", 1],
    ]);
  });

  it("guesses no card when two carry the same code", () => {
    expect(guessClient(balance(), [card(), card({ id: "c2" })])).toBeNull();
  });

  it("lets the office's choice win over the guess", () => {
    const setting = { companyId: "a", accountKey: "1001", clientId: "c2", counterCompanyId: null, email: null, termsDays: null, paused: false };
    expect(buildParties([row()], [card(), card({ id: "c2", hashavshevetCode: "x" })], [setting])[0].partyKey).toBe("client:c2");
  });

  it("prefers the bookkeeping address, and then greets nobody by name", () => {
    const [p] = buildParties([row()], [card({ paymentEmail: "pay@example.com", paymentTerms: "שוטף+60" })], []);
    expect(p).toMatchObject({ email: "pay@example.com", contactName: null, termsDays: 60, unreadTerms: null });
    const [q] = buildParties([row()], [card({ paymentTerms: "לפי הסכם" })], []);
    expect(q).toMatchObject({ termsDays: 30, unreadTerms: "לפי הסכם", contactName: "דנה" });
  });

  const [party] = buildParties([row()], [card()], []);
  it("sends when due, on fresh data, with an address and the switch on", () => {
    expect(plan(party)).toMatchObject({ status: "send", dueDate: "2026-10-31", remindersSent: 0 });
    expect(plan({ ...party, email: null })?.status).toBe("no_email");
    expect(plan({ ...party, lines: [{ ...party.lines[0], syncedOn: "2026-12-30" }] })?.status).toBe("stale");
    expect(plan({ ...party, lines: [{ ...party.lines[0], sendingEnabled: false }] })?.status).toBe("dry_run");
    expect(plan({ ...party, paused: true })?.status).toBe("paused");
    expect(plan(party, none, "2026-11-01")?.status).toBe("not_due");
    expect(plan({ ...party, lines: [{ ...party.lines[0], openAmount: 9 }] })).toBeNull();
  });

  it("writes every 3 days, and moves a day without sending to the next workday", () => {
    const days: string[] = [];
    let history = none;
    for (let d = 1; d <= 31; d++) {
      const day = `2026-12-${String(d).padStart(2, "0")}`;
      const p = planCustomer({ ...party, lines: [{ ...party.lines[0], syncedOn: day }] }, history, day, weekday);
      if (p?.status !== "send") continue;
      days.push(day);
      history = { lastSent: new Map([["client:c1", day]]), sentByDebt: new Map([["client:c1|2026-09-10", days.length]]) };
    }
    expect(days).toEqual(["2026-12-01", "2026-12-06", "2026-12-09", "2026-12-13", "2026-12-16"]);
  });

  it("keeps the same gap between the last email on a paid invoice and the first on the next one", () => {
    const paidOne: ReminderHistory = { lastSent: new Map([["client:c1", "2026-12-30"]]), sentByDebt: new Map([["client:c1|2026-08-01", 2]]) };
    expect(plan(party, paidOne)).toMatchObject({ status: "already_sent", nextDate: "2027-01-03", remindersSent: 0 });
  });

  it("stops after five emails and hands the customer to Reut once, the next day", () => {
    const five = (last: string): ReminderHistory => ({
      lastSent: new Map([["client:c1", last]]),
      sentByDebt: new Map([["client:c1|2026-09-10", 5]]),
    });
    const handed = plan(party, five("2026-12-30"));
    expect(handed).toMatchObject({ status: "handed_over", nextDate: null });
    if (!handed) throw new Error("no plan");
    expect(selectHandovers([handed], new Set(), today)).toHaveLength(1);
    expect(selectHandovers([handed], new Set(["client:c1|2026-09-10"]), today)).toEqual([]);
    const sameDay = plan(party, five(today));
    expect(selectHandovers(sameDay ? [sameDay] : [], new Set(), today)).toEqual([]);
  });
});

describe("monthly report day", () => {
  it("goes out once a month, on its day or on the next workday", () => {
    // 2026-12-17 is a Thursday, 2027-01-17 a Sunday and 2027-04-17 a Saturday.
    expect(isReportDue("2026-12-16", 17, "2026-11-17", weekday)).toBe(false);
    expect(isReportDue("2026-12-17", 17, "2026-11-17", weekday)).toBe(true);
    expect(isReportDue("2026-12-20", 17, "2026-12-17", weekday)).toBe(false);
    expect(isReportDue("2026-12-20", 17, "2026-11-17", weekday)).toBe(true);
    expect(isReportDue("2027-04-17", 17, "2027-03-17", weekday)).toBe(false);
    expect(isReportDue("2027-04-18", 17, "2027-03-17", weekday)).toBe(true);
  });

  it("does not send last month's report when it is switched on early in a month", () => {
    expect(isReportDue("2027-01-05", 17, null, weekday)).toBe(false);
    expect(isReportDue("2027-01-17", 17, null, weekday)).toBe(true);
  });

  it("still catches a day late in the month that rolled into the next one", () => {
    expect(isReportDue("2027-03-01", 28, "2027-01-28", weekday)).toBe(true);
  });
});
