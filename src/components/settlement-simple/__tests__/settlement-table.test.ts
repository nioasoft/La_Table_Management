import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SettlementTable } from "@/components/settlement-simple/settlement-table";
import type { SettlementLineItem } from "@/data-access/settlement-simple";

// Type-only in the component, but keep the database out of this test whatever happens
vi.mock("@/data-access/settlement-simple", () => ({}));

const item = (i: number, isMatched: boolean) =>
  ({
    commissionId: `c${i}`,
    supplierName: `ספק ${i}`,
    franchiseeName: `זכיין ${i}`,
    brandNameHe: "מותג",
    supplierAmount: 100,
    franchiseeAmount: isMatched ? 100 : 40,
    difference: isMatched ? 0 : 60,
    differencePercent: isMatched ? 0 : 60,
    commissionRate: 5,
    commissionAmount: 5,
    isMatched,
    hasFranchiseeData: true,
    hasAdjustment: false,
  }) as SettlementLineItem;

const render = (n: number) =>
  renderToStaticMarkup(
    createElement(SettlementTable, {
      items: Array.from({ length: n }, (_, i) => item(i, i % 4 !== 0)),
      onAdjust: vi.fn(),
      reportKey: "r",
    })
  );
const bodyRows = (html: string) => html.split("<tbody")[1].match(/<tr/g)?.length;

describe("SettlementTable", () => {
  it("renders one page of rows while the counts cover all of them", () => {
    const html = render(120);
    expect(bodyRows(html)).toBe(50);
    expect(html).toContain("הכל (120)");
    expect(html).toContain("התאמות (90)");
    expect(html).toContain("פערים (30)");
    expect(html).toContain("מציג 120 מתוך 120 רשומות");
    expect(html).toContain("עמוד 1 מתוך 3");
  });

  it("shows a short report in full, without page navigation", () => {
    const html = render(50);
    expect(bodyRows(html)).toBe(50);
    expect(html).not.toContain("עמוד 1 מתוך");
  });
});
