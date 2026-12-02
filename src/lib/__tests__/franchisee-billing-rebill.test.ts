import { describe, expect, it, vi } from "vitest";

import {
  calculateCanonicalApproval,
  canonicalStoredDecimal,
} from "@/lib/franchisee-billing-approval";
import {
  describeRebill,
  planDraftRebill,
  readRebillNotes,
  rebillFranchiseeDrafts,
  type RebillDraftRow,
  type RebillFranchiseeSettings,
  type RebillStore,
} from "@/lib/franchisee-billing-rebill";

const VAT = 0.18;

const settings: RebillFranchiseeSettings = {
  isActive: true,
  status: "active",
  royaltyTiers: [{ upTo: null, rate: 3.5 }],
  royaltyTiersConfirmed: true,
  royaltyTierBasis: "gross",
  royaltyIncludeTips: false,
  marketingFeeRate: "0.75",
};

/** A draft exactly as the upload wrote it under the old 3% scale. */
function draftAt(
  rate: number,
  overrides: Partial<RebillDraftRow> = {},
): RebillDraftRow {
  const inputs = {
    receipts: canonicalStoredDecimal(118_000, 6),
    tips: canonicalStoredDecimal(5_900, 6),
    includeTips: false,
    discountRatePoints: canonicalStoredDecimal(0, 2),
    ...overrides,
  };
  return {
    id: "billing-1",
    periodYear: 2026,
    periodMonth: 11,
    ...inputs,
    ...calculateCanonicalApproval(
      {
        ...inputs,
        grossBase: "0",
        netBase: "0",
        tierRate: "0",
        effectiveRate: "0",
        royaltyFull: "0",
        royalty: "0",
        discountValue: "0",
        marketing: "0",
        subtotal: "0",
        total: "0",
      },
      {
        tiers: [{ upTo: null, rate }],
        tierBasis: "gross",
        marketingRate: 0.75,
        vat: VAT,
      },
    ),
    ...overrides,
  };
}

const vatAlways = () => VAT;

describe("planDraftRebill", () => {
  it("recalculates a draft computed under the old rate", () => {
    const plan = planDraftRebill(settings, [draftAt(3)], vatAlways);

    expect(plan.skipped).toEqual([]);
    expect(plan.updates).toHaveLength(1);
    const [update] = plan.updates;
    expect(update.id).toBe("billing-1");
    expect(update.previousTierRate).toBe("3.00");
    expect(update.values.tierRate).toBe("3.50");
    expect(update.values.royalty).toBe(draftAt(3.5).royalty);
    expect(update.values.total).toBe(draftAt(3.5).total);
  });

  it("leaves a draft that already matches the settings alone", () => {
    const plan = planDraftRebill(settings, [draftAt(3.5)], vatAlways);

    expect(plan.updates).toEqual([]);
    expect(plan.skipped).toEqual([]);
  });

  it("keeps the discount the admin set on the row", () => {
    const discounted = draftAt(3, {
      discountRatePoints: canonicalStoredDecimal(1, 2),
    });

    const [update] = planDraftRebill(settings, [discounted], vatAlways).updates;

    expect(update.values.effectiveRate).toBe("2.50");
    expect(Number(update.values.discountValue)).toBeGreaterThan(0);
  });

  it("follows a change to billing on tips", () => {
    const plan = planDraftRebill(
      { ...settings, royaltyIncludeTips: true },
      [draftAt(3.5)],
      vatAlways,
    );

    const [update] = plan.updates;
    expect(update.includeTips).toBe(true);
    expect(update.values.grossBase).toBe(canonicalStoredDecimal(118_000, 6));
  });

  it.each([
    [{ royaltyTiersConfirmed: false }, "unconfirmed_tiers"],
    [{ royaltyTiers: [] }, "unconfirmed_tiers"],
    [{ royaltyTiers: null }, "unconfirmed_tiers"],
    [{ marketingFeeRate: null }, "missing_marketing_rate"],
    [{ isActive: false }, "inactive_franchisee"],
    [{ status: "suspended" }, "inactive_franchisee"],
  ] as const)(
    "skips every row while the settings could not bill (%o)",
    (change, reason) => {
      const plan = planDraftRebill(
        { ...settings, ...change },
        [draftAt(3), draftAt(3, { id: "billing-2", periodMonth: 10 })],
        vatAlways,
      );

      expect(plan.updates).toEqual([]);
      expect(plan.skipped).toEqual([
        { periodYear: 2026, periodMonth: 11, reason },
        { periodYear: 2026, periodMonth: 10, reason },
      ]);
    },
  );

  it("skips only the month that has no VAT rate", () => {
    const plan = planDraftRebill(
      settings,
      [draftAt(3), draftAt(3, { id: "billing-2", periodMonth: 10 })],
      (_year, month) => (month === 10 ? null : VAT),
    );

    expect(plan.updates.map((update) => update.id)).toEqual(["billing-1"]);
    expect(plan.skipped).toEqual([
      { periodYear: 2026, periodMonth: 10, reason: "missing_vat_rate" },
    ]);
  });

  it("refuses to bill a negative base", () => {
    const plan = planDraftRebill(
      settings,
      [draftAt(3, { tips: canonicalStoredDecimal(200_000, 6) })],
      vatAlways,
    );

    expect(plan.updates).toEqual([]);
    expect(plan.skipped).toEqual([
      { periodYear: 2026, periodMonth: 11, reason: "negative_base" },
    ]);
  });
});

function fakeStore(overrides: Partial<RebillStore> = {}): RebillStore {
  return {
    loadSettings: vi.fn(async () => settings),
    loadDraftRowsForUpdate: vi.fn(async () => [draftAt(3)]),
    loadVatRate: vi.fn(async () => VAT),
    updateDraft: vi.fn(async () => true),
    ...overrides,
  };
}

function operationsFor(store: RebillStore) {
  return {
    withTransaction: <T>(work: (s: RebillStore) => Promise<T>) => work(store),
  };
}

describe("rebillFranchiseeDrafts", () => {
  it("writes the recalculated rows and reports them", async () => {
    const store = fakeStore();

    const result = await rebillFranchiseeDrafts("f-1", operationsFor(store));

    expect(store.loadDraftRowsForUpdate).toHaveBeenCalledWith("f-1");
    expect(store.updateDraft).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      updated: [
        {
          periodYear: 2026,
          periodMonth: 11,
          previousTierRate: "3.00",
          tierRate: "3.50",
        },
      ],
      skipped: [],
    });
  });

  it("loads the VAT rate once per month", async () => {
    const store = fakeStore({
      loadDraftRowsForUpdate: vi.fn(async () => [
        draftAt(3),
        draftAt(3, { id: "billing-2" }),
      ]),
    });

    await rebillFranchiseeDrafts("f-1", operationsFor(store));

    expect(store.loadVatRate).toHaveBeenCalledTimes(1);
    expect(store.loadVatRate).toHaveBeenCalledWith({ year: 2026, month: 11 });
  });

  it("does not report a row approved before it could be rewritten", async () => {
    const store = fakeStore({ updateDraft: vi.fn(async () => false) });

    const result = await rebillFranchiseeDrafts("f-1", operationsFor(store));

    expect(result.updated).toEqual([]);
  });

  it("does nothing for an unknown franchisee", async () => {
    const store = fakeStore({ loadSettings: vi.fn(async () => null) });

    const result = await rebillFranchiseeDrafts("f-1", operationsFor(store));

    expect(result).toEqual({ updated: [], skipped: [] });
    expect(store.loadDraftRowsForUpdate).not.toHaveBeenCalled();
  });
});

describe("describeRebill", () => {
  it("says nothing when there were no open rows", () => {
    expect(describeRebill({ updated: [], skipped: [] })).toEqual([]);
  });

  it("names the month and the rate change", () => {
    expect(
      describeRebill({
        updated: [
          {
            periodYear: 2026,
            periodMonth: 11,
            previousTierRate: "3.00",
            tierRate: "3.50",
          },
        ],
        skipped: [],
      }),
    ).toEqual(["החיוב הפתוח של 11/2026 חושב מחדש לפי ההגדרות החדשות (מ-3% ל-3.5%)."]);
  });

  it("omits the rate when only another setting changed", () => {
    expect(
      describeRebill({
        updated: [
          {
            periodYear: 2026,
            periodMonth: 9,
            previousTierRate: "3.50",
            tierRate: "3.50",
          },
        ],
        skipped: [],
      }),
    ).toEqual(["החיוב הפתוח של 09/2026 חושב מחדש לפי ההגדרות החדשות."]);
  });

  it("explains a month that kept its old figures", () => {
    expect(
      describeRebill({
        updated: [],
        skipped: [
          { periodYear: 2026, periodMonth: 11, reason: "unconfirmed_tiers" },
        ],
      }),
    ).toEqual([
      "החיוב הפתוח של 11/2026 לא חושב מחדש: המדרגות חסרות או טרם אושרו.",
    ]);
  });
});

describe("readRebillNotes", () => {
  it("describes the rebill the save response carries", () => {
    const notes = readRebillNotes({
      franchisee: { id: "f-1" },
      billingRebill: {
        updated: [
          {
            periodYear: 2026,
            periodMonth: 11,
            previousTierRate: "3.00",
            tierRate: "3.50",
          },
        ],
        skipped: [],
      },
    });

    expect(notes).toEqual({
      lines: [
        "החיוב הפתוח של 11/2026 חושב מחדש לפי ההגדרות החדשות (מ-3% ל-3.5%).",
      ],
      error: null,
    });
  });

  it("passes on a failed recalculation", () => {
    expect(
      readRebillNotes({ franchisee: {}, billingRebillError: "נכשל" }),
    ).toEqual({ lines: [], error: "נכשל" });
  });

  it("stays quiet on a save that touched no royalty settings", () => {
    expect(readRebillNotes({ franchisee: {} })).toEqual({
      lines: [],
      error: null,
    });
  });

  it("does not trust a malformed body", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(
      readRebillNotes({ billingRebill: { updated: "nope" } }),
    ).toEqual({ lines: [], error: null });
  });
});
