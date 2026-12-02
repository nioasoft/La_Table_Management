import { describe, expect, it } from "vitest";

import {
  deriveBrandExportGate,
  exportReadinessKey,
  hashavshevetExportUrl,
} from "@/components/franchisee-billing-export";

describe("franchisee billing export links", () => {
  it("builds the status URL for the selected local billing period", () => {
    expect(hashavshevetExportUrl({ year: 2026, month: 7 })).toBe(
      "/api/franchisee-billing/hashavshevet-export?year=2026&month=7&mode=status",
    );
  });

  it.each(["royalty", "marketing"] as const)(
    "builds a separate %s file URL for each brand",
    (itemType) => {
      const url = hashavshevetExportUrl(
        { year: 2026, month: 7 },
        "brand-1",
        itemType,
      );
      const parsed = new URL(url, "http://localhost");

      expect(parsed.pathname).toBe(
        "/api/franchisee-billing/hashavshevet-export",
      );
      expect(Object.fromEntries(parsed.searchParams)).toEqual({
        year: "2026",
        month: "7",
        brandId: "brand-1",
        itemType,
      });
    },
  );

  it("derives the 7/8 label, exact missing names and disabled state", () => {
    expect(deriveBrandExportGate({
      brandId: "brand-1",
      brandCode: "MINNA_TOMEI",
      brandName: "מינה טומאיי",
      readyCount: 7,
      totalActive: 8,
      canExport: false,
      missing: [{
        franchiseeId: "franchisee-8",
        franchiseeName: "מינה טומאיי קריון",
      }],
    })).toEqual({
      coverageLabel: "7/8",
      missingNames: ["מינה טומאיי קריון"],
      exportDisabled: true,
    });
  });
});

describe("exportReadinessKey", () => {
  const draft = {
    id: "b1",
    status: "draft" as const,
    noRevenueReason: null,
    total: "100.000000",
  };
  const other = { ...draft, id: "b2" };

  it("changes when a row is locked", () => {
    expect(exportReadinessKey([draft])).not.toBe(
      exportReadinessKey([{ ...draft, status: "approved" }]),
    );
  });

  it("changes when a row is marked without revenue", () => {
    expect(exportReadinessKey([draft])).not.toBe(
      exportReadinessKey([
        { ...draft, noRevenueReason: "סגור לשיפוץ", total: "0.000000" },
      ]),
    );
  });

  it("changes when one row is reopened as another is locked", () => {
    expect(
      exportReadinessKey([{ ...draft, status: "approved" }, other]),
    ).not.toBe(exportReadinessKey([draft, { ...other, status: "approved" }]));
  });

  it("does not depend on the order the rows arrive in", () => {
    expect(exportReadinessKey([draft, other])).toBe(
      exportReadinessKey([other, draft]),
    );
  });
});
