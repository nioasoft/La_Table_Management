import { describe, expect, it } from "vitest";

import { buildRevenueCheck, type RevenueCheckInput, type RevenueDocument } from "@/lib/pnl/revenue-check";

const doc = (clientId: string, side: "client" | "tabit", amount: number, clientCode: string | null = null, over: Partial<RevenueDocument> = {}): RevenueDocument => ({
  clientId,
  clientName: clientId,
  clientCode,
  side,
  amount,
  netAmount: null,
  hasInvoice: false,
  ...over,
});
const check = (over: Partial<RevenueCheckInput> = {}) =>
  buildRevenueCheck({
    ledger: 100000,
    restaurants: [{ name: "דוגמה", turnover: { receipts: 128000, tips: 10000, vatFactor: 1.18 } }],
    documents: [],
    ...over,
  });

describe("buildRevenueCheck", () => {
  it("compares with the turnover without tips and VAT", () => {
    expect(check()).toMatchObject({ turnover: 100000, gap: 0, isOff: false, differences: [] });
  });

  it("takes off what a client reported below Tabit", () => {
    const result = check({ ledger: 95000, documents: [doc("א", "client", 14100), doc("א", "tabit", 20000)] });
    expect(result).toMatchObject({ gap: 0, isOff: false, differences: [{ name: "א", amount: -5000, note: null }] });
  });

  it("a few hundred is fine, a thousand is not, in either direction", () => {
    expect(check({ ledger: 100900 })?.isOff).toBe(false);
    expect(check({ ledger: 101000 })).toMatchObject({ gap: 1000, isOff: true });
    expect(check({ ledger: 99000 })).toMatchObject({ gap: -1000, isOff: true });
  });

  it("adds a client up over two restaurants on one invoice", () => {
    const turnover = { receipts: 59000, tips: 0, vatFactor: 1.18 };
    const result = check({
      restaurants: [{ name: "א", turnover }, { name: "ב", turnover }],
      documents: [doc("x", "client", 3000), doc("x", "tabit", 1000), doc("x", "tabit", 2000)],
    });
    expect(result).toMatchObject({ turnover: 100000, gap: 0, differences: [] });
  });

  it("names the side that is missing, and leaves alone a client that only has one", () => {
    const result = check({ documents: [doc("חסר", "tabit", 1180), doc("כרטיס", "tabit", 500, "GIFTCARD"), doc("חבר", "client", 500, "HEVER")] });
    expect(result?.differences).toEqual([{ name: "חסר", amount: -1000, note: "client" }]);
  });

  it("counts an invoice that covers two restaurants once", () => {
    const documents = [doc("x", "client", 30000, null, { hasInvoice: true }), doc("x", "client", 10000), doc("x", "tabit", 20000), doc("x", "tabit", 10000)];
    expect(check({ documents })).toMatchObject({ gap: 0, differences: [] });
  });

  it("two restaurants with an invoice each, or with none, are both counted", () => {
    for (const hasInvoice of [true, false]) {
      const documents = [doc("x", "client", 5900, null, { hasInvoice }), doc("x", "client", 5900, null, { hasInvoice }), doc("x", "tabit", 11800)];
      expect(check({ documents })?.differences).toEqual([]);
    }
  });

  it("uses what is booked: Wolt's net amount, and half of a La Table meal", () => {
    const documents = [doc("וולט", "client", 11800, "WOLT", { netAmount: 10620 }), doc("וולט", "tabit", 11800, "WOLT"), doc("לה טייבל", "tabit", 4720, "LATABLE")];
    expect(check({ ledger: 97000, documents })).toMatchObject({
      gap: 0,
      differences: [
        { name: "לה טייבל", amount: -2000, note: "half" },
        { name: "וולט", amount: -1000, note: null },
      ],
    });
  });

  it("says nothing until every restaurant of the company has a turnover", () => {
    expect(check({ restaurants: [] })).toBeNull();
    expect(check({ restaurants: [{ name: "א", turnover: { receipts: 1, tips: 0, vatFactor: 1.18 } }, { name: "ב", turnover: null }] })).toBeNull();
  });
});
