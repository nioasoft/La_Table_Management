import { describe, expect, it } from "vitest";

import { buildReport, type SectionInfo } from "../build-report";
import { buildOverview, type OverviewSource } from "../overview";

const MONTH = "2026-11";
const section = (id: string, kind: SectionInfo["kind"], position: number, target: number | null = null): SectionInfo => ({
  id,
  name: id,
  kind,
  position,
  defaultOpen: false,
  target,
});

function company(id: string, amounts: Record<string, number>, foodTarget: number | null = null): OverviewSource {
  const sections = [section("revenue", "revenue", 1), section("food", "cost", 2, foodTarget), section("rent", "expense", 3), section("out", "excluded", 4)];
  const accounts = Object.keys(amounts).map((key) => ({ accountKey: key, name: key, displayName: null, sortCode: null, sectionId: key === "stray" ? null : key }));
  const report = buildReport({
    month: MONTH,
    view: { span: "1", lastYear: false, ytd: false },
    flagUntil: MONTH,
    sections,
    sortCodeSections: new Map(),
    accounts,
    settings: [],
    amounts: Object.entries(amounts).map(([accountKey, amount]) => ({ accountKey, month: MONTH, amount })),
  });
  return { id, name: id, report, positions: new Map(sections.map((s) => [s.id, s.position])) };
}

describe("buildOverview", () => {
  const overview = buildOverview(MONTH, [
    company("a", { revenue: 1000, rent: -100, stray: -10 }),
    company("b", { revenue: 2000, food: -700, rent: -100, out: -500 }, 0.3),
    company("c", {}),
  ]);

  it("puts the sections in the catalogue's order, also one the first company does not have", () => {
    expect(overview.sections.map((s) => s.id)).toEqual(["food", "rent", "unassigned"]);
  });

  it("each company's share is of its own income", () => {
    const rent = overview.sections[1].cells;
    expect(rent.map((c) => c && [c.amount, c.share])).toEqual([[100, 0.1], [100, 0.05], null]);
  });

  it("marks a share above that company's own target", () => {
    expect(overview.sections[0].cells).toEqual([null, { amount: 700, share: 0.35, target: 0.3, overTarget: true }, null]);
  });

  it("the totals are the reports' own, without what is out of the report", () => {
    expect(overview.totals.revenue.map((c) => c?.amount)).toEqual([1000, 2000, undefined]);
    expect(overview.totals.profit.map((c) => c?.amount)).toEqual([890, 1200, undefined]);
  });

  it("a company without data in the month keeps its column, and says so", () => {
    expect(overview.companies.map((c) => c.hasData)).toEqual([true, true, false]);
  });
});
