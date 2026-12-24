import type { Cell, PnlReport, SectionKind } from "./build-report";

/** One month of all the restaurants side by side: their reports' sections and totals, never single accounts. */

export interface OverviewSource {
  id: string;
  name: string;
  /** Of the one compared month. */
  report: Pick<PnlReport, "columns" | "sections" | "totals">;
  /** The catalogue's order, by section id. */
  positions: ReadonlyMap<string, number>;
}

export interface OverviewCell extends Cell {
  target: number | null;
  overTarget: boolean;
}

export interface OverviewRow {
  id: string;
  name: string;
  kind: SectionKind;
  /** One per company. null = the company has nothing in this section, or no data at all. */
  cells: Array<OverviewCell | null>;
}

export interface PnlOverview {
  month: string;
  companies: Array<{ id: string; name: string; hasData: boolean }>;
  /** Without the income: it is the total above them. */
  sections: OverviewRow[];
  totals: Record<keyof PnlReport["totals"], Array<Cell | null>>;
}

/** The reports hold one column, the compared month. */
const COLUMN = 0;

export function buildOverview(month: string, sources: readonly OverviewSource[]): PnlOverview {
  const hasData = (s: OverviewSource) => s.report.columns[COLUMN].hasData;
  const infoOf = new Map<string, { id: string; name: string; kind: SectionKind; position: number }>();
  for (const { report, positions } of sources) {
    for (const { id, name, kind } of report.sections) {
      if (kind !== "revenue") infoOf.set(id, { id, name, kind, position: positions.get(id) ?? Number.MAX_SAFE_INTEGER });
    }
  }
  const cellOf = (source: OverviewSource, sectionId: string): OverviewCell | null => {
    const section = hasData(source) ? source.report.sections.find((s) => s.id === sectionId) : undefined;
    return section ? { ...section.cells[COLUMN], target: section.target ?? null, overTarget: section.overTarget[COLUMN] } : null;
  };
  const total = (key: keyof PnlReport["totals"]) => sources.map((s) => (hasData(s) ? s.report.totals[key][COLUMN] : null));
  return {
    month,
    companies: sources.map((s) => ({ id: s.id, name: s.name, hasData: hasData(s) })),
    sections: [...infoOf.values()]
      .sort((a, b) => a.position - b.position)
      .map(({ id, name, kind }) => ({ id, name, kind, cells: sources.map((s) => cellOf(s, id)) })),
    totals: { revenue: total("revenue"), expenses: total("expenses"), profit: total("profit") },
  };
}
