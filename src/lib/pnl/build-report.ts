import { reportColumns, type ColumnSpec, type ReportView } from "./months";

/**
 * The P&L report as a pure function: monthly amounts per account in,
 * sections → accounts → cells out. Amounts come in with Hashavshevet's signs
 * (income positive, expense negative); outside the revenue section they are
 * shown flipped, so a cost reads as a positive number and a credit as negative.
 */

export type SectionKind = "revenue" | "cost" | "expense" | "finance" | "unassigned";

export interface SectionInfo {
  id: string;
  name: string;
  kind: SectionKind;
  position: number;
  defaultOpen: boolean;
}

export interface AccountInfo {
  accountKey: string;
  /** The name in Hashavshevet. */
  name: string;
  /** Reut's own name for the row; display only. */
  displayName: string | null;
  sortCode: number | null;
  /** Set only when this one account leaves its sort code's section. */
  sectionId: string | null;
}

export interface MonthlyAmount {
  accountKey: string;
  month: string;
  amount: number;
}

export interface ReportInput {
  month: string;
  view: ReportView;
  sections: readonly SectionInfo[];
  sortCodeSections: ReadonlyMap<number, string>;
  accounts: readonly AccountInfo[];
  amounts: readonly MonthlyAmount[];
}

export interface Cell {
  amount: number;
  /** Share of the column's revenue, 0–1. null when the cell or the column's revenue is zero. */
  share: number | null;
}

export interface ReportAccount {
  accountKey: string;
  name: string;
  /** Hashavshevet's name, only when the shown one differs. */
  originalName: string | null;
  sortCode: number | null;
  cells: Cell[];
}

export interface ReportSection extends Omit<SectionInfo, "position"> {
  cells: Cell[];
  accounts: ReportAccount[];
}

export interface PnlReport {
  month: string;
  view: ReportView;
  columns: Array<ColumnSpec & { hasData: boolean }>;
  sections: ReportSection[];
  totals: { revenue: Cell[]; expenses: Cell[]; profit: Cell[] };
}

const UNASSIGNED: SectionInfo = {
  id: "unassigned",
  name: "לא משויך",
  kind: "unassigned",
  position: Number.MAX_SAFE_INTEGER,
  defaultOpen: true,
};

const toAgorot = (shekels: number): number => Math.round(shekels * 100);
/** `+ 0` turns -0 into 0. */
const toShekels = (agorot: number): number => agorot / 100 + 0;
const addColumns = (rows: readonly number[][], width: number): number[] =>
  Array.from({ length: width }, (_, i) => rows.reduce((sum, row) => sum + row[i], 0));

interface SectionSource {
  sections: readonly SectionInfo[];
  sortCodeSections: ReadonlyMap<number, string>;
}

/** An account's own section wins over its sort code's; with neither it is unassigned. */
export function sectionResolver({ sections, sortCodeSections }: SectionSource) {
  const byId = new Map(sections.map((s) => [s.id, s]));
  return (account: Pick<AccountInfo, "sortCode" | "sectionId"> | undefined): SectionInfo => {
    const mapped = account?.sortCode == null ? undefined : sortCodeSections.get(account.sortCode);
    return byId.get(account?.sectionId ?? mapped ?? "") ?? UNASSIGNED;
  };
}

/** accountKey → agorot per column. */
function columnAmounts(amounts: readonly MonthlyAmount[], columns: readonly ColumnSpec[]): Map<string, number[]> {
  const byAccount = new Map<string, number[]>();
  for (const { accountKey, month, amount } of amounts) {
    columns.forEach((column, i) => {
      if (!column.months.includes(month)) return;
      const row = byAccount.get(accountKey) ?? columns.map(() => 0);
      row[i] += toAgorot(amount);
      byAccount.set(accountKey, row);
    });
  }
  return byAccount;
}

const bySortCodeThenName = (a: ReportAccount, b: ReportAccount): number =>
  (a.sortCode ?? Infinity) - (b.sortCode ?? Infinity) || a.name.localeCompare(b.name, "he");

export function buildReport(input: ReportInput): PnlReport {
  const columns = reportColumns(input.month, input.view);
  const amounts = columnAmounts(input.amounts, columns);
  const infoOf = new Map(input.accounts.map((a) => [a.accountKey, a]));
  const sectionOf = sectionResolver(input);

  const rows = [...amounts.entries()]
    .filter(([, row]) => row.some((a) => a !== 0))
    .map(([accountKey, row]) => {
      const info = infoOf.get(accountKey);
      return { accountKey, info, row, section: sectionOf(info) };
    });

  const width = columns.length;
  const revenue = addColumns(rows.filter((r) => r.section.kind === "revenue").map((r) => r.row), width);
  const profit = addColumns(rows.map((r) => r.row), width);
  const cells = (row: readonly number[], sign: 1 | -1): Cell[] =>
    row.map((agorot, i) => ({
      amount: toShekels(sign * agorot),
      share: revenue[i] === 0 || agorot === 0 ? null : (sign * agorot) / revenue[i],
    }));
  const signOf = (section: SectionInfo): 1 | -1 => (section.kind === "revenue" ? 1 : -1);

  const used = [...new Set(rows.map((r) => r.section))].sort((a, b) => a.position - b.position);
  const sections = used.map(({ position: _position, ...section }): ReportSection => {
    const own = rows.filter((r) => r.section.id === section.id);
    const sign = signOf({ ...section, position: 0 });
    const accounts = own.map(({ accountKey, info, row }): ReportAccount => {
      const original = info?.name ?? accountKey;
      const name = info?.displayName ?? original;
      return {
        accountKey,
        name,
        originalName: name === original ? null : original,
        sortCode: info?.sortCode ?? null,
        cells: cells(row, sign),
      };
    });
    return { ...section, cells: cells(addColumns(own.map((r) => r.row), width), sign), accounts: accounts.sort(bySortCodeThenName) };
  });

  return {
    month: input.month,
    view: input.view,
    columns: columns.map((c, i) => ({ ...c, hasData: rows.some((r) => r.row[i] !== 0) })),
    sections,
    totals: {
      revenue: cells(revenue, 1),
      expenses: cells(profit.map((p, i) => p - revenue[i]), -1),
      profit: cells(profit, 1),
    },
  };
}
