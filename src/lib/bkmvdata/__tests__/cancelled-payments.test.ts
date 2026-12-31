import { describe, it, expect } from "vitest";
import { parseContent } from "../parser";
import { buildSupplierSummary } from "../summaries";
import { buildMonthlyBreakdown, getBankCreditsForPeriod } from "../monthly-breakdown";

interface Leg {
  journal: number;
  account: string;
  side: "debit" | "credit";
  amount: number;
  ref1?: string;
  ref2?: string;
  date?: string;
}

const put = (chars: string[], at: number, text: string) =>
  [...text].forEach((ch, i) => (chars[at + i] = ch));

function b100({ journal, account, side, amount, ref1 = "", ref2 = "", date = "20260722" }: Leg): string {
  const chars = Array.from({ length: 230 }, () => " ");
  put(chars, 0, "B100");
  put(chars, 13, "500000000");
  put(chars, 22, String(journal).padStart(10, "0"));
  put(chars, 60, ref1.padStart(20, "0"));
  put(chars, 83, ref2.padStart(20, "0"));
  put(chars, 156, date);
  put(chars, 164, date);
  put(chars, 172, account);
  put(chars, 202, side === "debit" ? "1" : "2");
  put(chars, 206, "+");
  put(chars, 207, String(Math.round(amount * 100)).padStart(14, "0"));
  return chars.join("");
}

const purchases = (legs: Leg[]) => {
  const result = parseContent(legs.map(b100).join("\r\n"), "hashavshevet");
  buildSupplierSummary(result);
  const july = buildMonthlyBreakdown(result.transactions)["2026-07"] ?? [];
  const total = result.supplierSummary.get("ספק")?.totalAmount ?? 0;
  // The two places that count purchases must agree.
  expect(july.find((s) => s.supplierName === "ספק")?.amount ?? 0).toBe(total);
  return total;
};

const invoice = (journal: number, amount: number, ref2: string): Leg[] => [
  { journal, account: "קניות", side: "debit", amount: amount / 1.18, ref2 },
  { journal, account: "מעמ תשומות", side: "debit", amount: amount - amount / 1.18, ref2 },
  { journal, account: "ספק", side: "credit", amount, ref2 },
];
const payment = (journal: number, amount: number, ref1: string, from = "בנק הפועלים"): Leg[] => [
  { journal, account: "ספק", side: "debit", amount, ref1 },
  { journal, account: from, side: "credit", amount, ref1 },
];
const cancellation = (journal: number, amount: number, ref1: string, from = "בנק הפועלים"): Leg[] => [
  { journal, account: from, side: "debit", amount, ref1 },
  { journal, account: "ספק", side: "credit", amount, ref1 },
];

describe("cancelled payments are not purchases", () => {
  it("does not count the credit that cancels a payment", () => {
    expect(
      purchases([...invoice(1, 1180, "12897"), ...payment(2, 1180, "15271"), ...cancellation(3, 1180, "15271")])
    ).toBe(1180);
  });

  it("ignores a zero withholding-tax leg on the payment", () => {
    const withholding: Leg = { journal: 2, account: "ניכוי מס במקור", side: "credit", amount: 0, ref1: "15271" };
    expect(purchases([...payment(2, 500, "15271"), withholding, ...cancellation(3, 500, "15271")])).toBe(0);
  });

  it("keeps an invoice paid under its own number", () => {
    expect(purchases([...invoice(1, 1180, "977"), ...payment(2, 1180, "977", "דיינרס עסק")])).toBe(1180);
  });

  it("keeps a VAT-free invoice paid under its own number", () => {
    const vatFree: Leg[] = [
      { journal: 1, account: "קניות", side: "debit", amount: 900, ref1: "977" },
      { journal: 1, account: "ספק", side: "credit", amount: 900, ref1: "977" },
    ];
    expect(purchases([...vatFree, ...payment(2, 900, "977")])).toBe(900);
  });

  it("keeps a transfer between two accounts of the same supplier", () => {
    const other = "ספק ישן";
    expect(purchases([...payment(2, 700, "4327", other), ...cancellation(3, 700, "4327", other)])).toBe(700);
  });

  it("keeps a credit with another reference, amount or bank account", () => {
    expect(purchases([...payment(2, 500, "1"), ...cancellation(3, 500, "2")])).toBe(500);
    expect(purchases([...payment(2, 500, "1"), ...cancellation(3, 501, "1")])).toBe(501);
    expect(purchases([...payment(2, 500, "1"), ...cancellation(3, 500, "1", "דיינרס עסק")])).toBe(500);
  });

  it("lets one payment explain one cancellation only", () => {
    expect(
      purchases([...payment(2, 500, "1"), ...cancellation(3, 500, "1"), ...cancellation(4, 500, "1")])
    ).toBe(500);
  });

  it("does not flag transfers between payment accounts", () => {
    const legs = (["debit", "credit"] as const).flatMap((side, i): Leg[] => [
      { journal: i + 1, account: "דיינרס עסק", side, amount: 300, ref1: "5" },
      { journal: i + 1, account: "בנק הפועלים", side: side === "debit" ? "credit" : "debit", amount: 300, ref1: "5" },
    ]);
    const { transactions } = parseContent(legs.map(b100).join("\r\n"), "hashavshevet");
    expect(transactions.some((tx) => tx.isCancelledPayment)).toBe(false);
  });
});

describe("bank credits are pointed out, and still counted", () => {
  const flagged = (legs: Leg[], from = "2026-07-01", to = "2026-07-31") => {
    const { transactions } = parseContent(legs.map(b100).join("\r\n"), "hashavshevet");
    const breakdown = buildMonthlyBreakdown(transactions, new Map([["ספק", "s1"]]));
    return getBankCreditsForPeriod(breakdown, "s1", from, to);
  };

  it("flags a refund into the bank with its date and amount", () => {
    const refund = cancellation(3, 500, "88");
    expect(purchases(refund)).toBe(500);
    expect(flagged(refund)).toEqual([{ date: "2026-07-22", amount: 500 }]);
    expect(flagged(refund, "2026-08-01", "2026-09-30")).toEqual([]);
  });

  it("does not flag invoices, or a cancellation that was already left out", () => {
    expect(flagged(invoice(1, 1180, "977"))).toEqual([]);
    expect(flagged([...payment(2, 500, "1"), ...cancellation(3, 500, "1")])).toEqual([]);
  });

  it("does not flag an invoice that shares a journal number with an unrelated card line", () => {
    const supplier: Leg = { journal: 9, account: "ספק", side: "credit", amount: 2048 };
    expect(flagged([supplier, { journal: 9, account: "כ.אשראי", side: "debit", amount: 11275.09 }])).toEqual([]);
    expect(flagged([supplier, { journal: 9, account: "כ.אשראי", side: "credit", amount: 2048 }])).toEqual([]);
  });

  it("adds nothing to entries without a bank credit", () => {
    const { transactions } = parseContent(invoice(1, 1180, "977").map(b100).join("\r\n"), "hashavshevet");
    expect(buildMonthlyBreakdown(transactions)["2026-07"].every((e) => !("bankCredits" in e))).toBe(true);
  });
});
