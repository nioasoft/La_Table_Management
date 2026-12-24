import { departmentOf, LABOR_SECTION, type Department } from "./departments";
import { flagOf, historyOf, isWaterAccount, type CellFlag } from "./flags";
import { reportColumns, type ColumnSpec, type ReportView } from "./months";

/**
 * The P&L report as a pure function: monthly amounts per account in,
 * sections → accounts → cells out. Amounts come in with Hashavshevet's signs
 * (income positive, expense negative); outside the revenue section they are
 * shown flipped, so a cost reads as a positive number and a credit as negative.
 */

/** "excluded": not operational, so out of the report, its totals and its percentages. */
export type SectionKind = "revenue" | "cost" | "expense" | "finance" | "excluded" | "unassigned";

export interface SectionInfo {
  id: string;
  name: string;
  kind: SectionKind;
  position: number;
  defaultOpen: boolean;
  /** The most it should take of the revenue in this company, 0–1. Empty = no target. */
  target?: number | null;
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

/** Reut's layer on one amount. Amounts are in Hashavshevet's sign. */
export interface CellSetting {
  accountKey: string;
  month: string;
  manualAmount: number | null;
  checked: boolean;
  /** Checked and not fine: it stays on the list, as something to handle. */
  problem: boolean;
  note: string | null;
  /** The ledger's amount when she saved it. */
  ledgerAmount: number;
}

export interface ReportInput {
  /** The last month that ended: later months are still being posted, so nothing is missing in them yet. */
  flagUntil: string;
  settings: readonly CellSetting[];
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

/** What still waits for Reut, loudest first. */
const OPEN_FLAGS = ["problem", "missing", "jump"] as const;
export type OpenFlag = (typeof OPEN_FLAGS)[number];

/** A month's amount of one account, with what Reut should know about it. Amounts are in the shown sign. */
export interface AccountCell extends Cell {
  /** Red, yellow, blue, grey on the screen. */
  mark: CellFlag | "problem" | "manual" | "checked" | null;
  /** What Hashavshevet says. */
  ledger: number;
  note: string | null;
  /** A manual amount the ledger has since replaced. */
  replaced: number | null;
}

export interface ReportAccount {
  accountKey: string;
  name: string;
  /** Hashavshevet's name, only when the shown one differs. */
  originalName: string | null;
  sortCode: number | null;
  /** The department line it sits under. */
  groupId: string | null;
  cells: AccountCell[];
}

/** One line for several accounts of a section that belong together. */
export interface ReportGroup extends Department {
  /** `flag`: the loudest thing to look at among its accounts. */
  cells: Array<Cell & { flag: OpenFlag | null }>;
}

export interface ReportSection extends Omit<SectionInfo, "position"> {
  cells: Cell[];
  /** Per column: its share is above the section's target. */
  overTarget: boolean[];
  /** A line in the middle of the section, adding up the first `count` accounts. */
  subtotal: { count: number; cells: Cell[] } | null;
  accounts: ReportAccount[];
  /** In the order they are shown; each one's accounts follow one another in `accounts`. */
  groups: ReportGroup[];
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
  defaultOpen: false,
};

/**
 * Inside food cost: transfers between branches, opening and closing stock,
 * inter-company purchases and petty cash. The same code in all seven companies.
 * Reut wants the suppliers' purchases added up before these.
 */
const FOOD_SECTION = "food";
const NOT_PURCHASES_SORT_CODE = 711;
const isPurchase = (sortCode: number | null | undefined): boolean => sortCode !== NOT_PURCHASES_SORT_CODE;

/** Compared as shown, to a tenth of a percent: 31.0% never reads as above 31%. */
const isAbove = (share: number | null, target: number): boolean => share !== null && Math.round(share * 1000) > Math.round(target * 1000);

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

const cellId = (accountKey: string, month: string): string => `${month} ${accountKey}`;

/** The ledger with Reut's manual amounts in place, wherever the ledger is still what she saw. */
class Amounts {
  private readonly ledger = new Map<string, number>();
  private readonly settings: Map<string, CellSetting>;

  constructor({ amounts, settings }: Pick<ReportInput, "amounts" | "settings">) {
    this.settings = new Map(settings.map((s) => [cellId(s.accountKey, s.month), s]));
    for (const a of amounts) {
      const id = cellId(a.accountKey, a.month);
      this.ledger.set(id, (this.ledger.get(id) ?? 0) + toAgorot(a.amount));
    }
  }

  ledgerOf = (accountKey: string, month: string): number => this.ledger.get(cellId(accountKey, month)) ?? 0;

  settingOf(accountKey: string, month: string): (CellSetting & { current: boolean }) | null {
    const setting = this.settings.get(cellId(accountKey, month));
    return setting ? { ...setting, current: toAgorot(setting.ledgerAmount) === this.ledgerOf(accountKey, month) } : null;
  }

  shown(accountKey: string, month: string): number {
    const setting = this.settingOf(accountKey, month);
    return setting?.current && setting.manualAmount !== null ? toAgorot(setting.manualAmount) : this.ledgerOf(accountKey, month);
  }
}

const bySortCodeThenName = (a: ReportAccount, b: ReportAccount): number =>
  (a.sortCode ?? Infinity) - (b.sortCode ?? Infinity) || a.name.localeCompare(b.name, "he");

/** Brings each department's accounts together, at the place of its first one. */
function byDepartment(accounts: readonly ReportAccount[]): ReportAccount[] {
  const first = new Map<string, number>();
  accounts.forEach((a, i) => a.groupId !== null && !first.has(a.groupId) && first.set(a.groupId, i));
  const placeOf = (a: ReportAccount, i: number) => (a.groupId === null ? i : (first.get(a.groupId) ?? i));
  return accounts
    .map((account, i) => ({ account, i, place: placeOf(account, i) }))
    .sort((a, b) => a.place - b.place || a.i - b.i)
    .map(({ account }) => account);
}

interface Row {
  accountKey: string;
  info: AccountInfo | undefined;
  section: SectionInfo;
  /** Agorot per column, in Hashavshevet's sign. */
  amounts: number[];
  marks: Array<Pick<AccountCell, "mark" | "note"> & { ledger: number; replaced: number | null }>;
}

function markOf(input: ReportInput, amounts: Amounts, row: Pick<Row, "accountKey" | "info" | "section">, month: string): Row["marks"][number] {
  const { accountKey, section } = row;
  const ledger = amounts.ledgerOf(accountKey, month);
  const setting = amounts.settingOf(accountKey, month);
  const manual = setting?.manualAmount ?? null;
  const own = { ledger, note: setting?.note ?? null, replaced: manual !== null && !setting?.current ? toAgorot(manual) : null };
  if (manual !== null && setting?.current) return { ...own, mark: "manual" };
  // Year-end entries are irregular by nature.
  if (month > input.flagUntil || section.kind === "finance") return { ...own, mark: null };
  const history = historyOf(month).map((m) => amounts.shown(accountKey, m));
  const flag = flagOf(ledger, history, {
    expense: section.kind === "expense",
    water: isWaterAccount(row.info?.name ?? accountKey),
  });
  if (!flag || !setting?.current) return { ...own, mark: flag };
  return { ...own, mark: setting.problem ? "problem" : setting.checked ? "checked" : flag };
}

const NO_MARK = { mark: null, note: null, replaced: null } as const;

function reportRows(input: ReportInput, columns: readonly ColumnSpec[]): { rows: Row[]; hasData: boolean[] } {
  const amounts = new Amounts(input);
  const infoOf = new Map(input.accounts.map((a) => [a.accountKey, a]));
  const sectionOf = sectionResolver(input);
  const keys = [...new Set([...input.amounts, ...input.settings].map((a) => a.accountKey))].filter(
    (key) => sectionOf(infoOf.get(key)).kind !== "excluded"
  );
  const sums = new Map(
    keys.map((key) => [key, columns.map((c) => c.months.reduce((sum, month) => sum + amounts.shown(key, month), 0))])
  );
  const hasData = columns.map((_, i) => [...sums.values()].some((row) => row[i] !== 0));
  const rows = keys.map((accountKey): Row => {
    const info = infoOf.get(accountKey);
    const row = { accountKey, info, section: sectionOf(info), amounts: sums.get(accountKey) ?? [] };
    return {
      ...row,
      // A month nobody posted to is not a month with everything missing.
      marks: columns.map((c, i) =>
        c.kind === "month" && hasData[i] ? markOf(input, amounts, row, c.months[0]) : { ...NO_MARK, ledger: row.amounts[i] }
      ),
    };
  });
  // An expected account with nothing in any shown month still has its row: that is the whole point.
  return { rows: rows.filter((r) => r.amounts.some((a) => a !== 0) || r.marks.some((m) => m.mark || m.note)), hasData };
}

export function buildReport(input: ReportInput): PnlReport {
  const columns = reportColumns(input.month, input.view);
  const { rows, hasData } = reportRows(input, columns);

  const width = columns.length;
  const revenue = addColumns(rows.filter((r) => r.section.kind === "revenue").map((r) => r.amounts), width);
  const profit = addColumns(rows.map((r) => r.amounts), width);
  const cells = (row: readonly number[], sign: 1 | -1): Cell[] =>
    row.map((agorot, i) => ({
      amount: toShekels(sign * agorot),
      share: revenue[i] === 0 || agorot === 0 ? null : (sign * agorot) / revenue[i],
    }));

  const used = [...new Set(rows.map((r) => r.section))].sort((a, b) => a.position - b.position);
  const sections = used.map(({ position: _position, ...section }): ReportSection => {
    const own = rows.filter((r) => r.section.id === section.id);
    const sign = section.kind === "revenue" ? 1 : -1;
    const accounts = own.map(({ accountKey, info, amounts, marks }): ReportAccount => {
      const original = info?.name ?? accountKey;
      const name = info?.displayName ?? original;
      return {
        accountKey,
        name,
        originalName: name === original ? null : original,
        sortCode: info?.sortCode ?? null,
        groupId: section.id === LABOR_SECTION ? (departmentOf(original)?.id ?? null) : null,
        cells: cells(amounts, sign).map((cell, i) => ({
          ...cell,
          ...marks[i],
          ledger: toShekels(sign * marks[i].ledger),
          replaced: marks[i].replaced === null ? null : toShekels(sign * marks[i].replaced),
        })),
      };
    });
    accounts.sort(bySortCodeThenName);
    const sectionCells = cells(addColumns(own.map((r) => r.amounts), width), sign);
    const target = section.target ?? null;
    const ordered = byDepartment(accounts);
    const groups = [...new Set(ordered.flatMap((a) => a.groupId ?? []))].map((id): ReportGroup => {
      const members = own.filter((r) => ordered.some((a) => a.groupId === id && a.accountKey === r.accountKey));
      return {
        id,
        name: departmentOf(members[0].info?.name ?? members[0].accountKey)?.name ?? id,
        cells: cells(addColumns(members.map((r) => r.amounts), width), sign).map((cell, i) => ({
          ...cell,
          flag: OPEN_FLAGS.find((flag) => members.some((r) => r.marks[i].mark === flag)) ?? null,
        })),
      };
    });
    const total = {
      ...section,
      groups,
      cells: sectionCells,
      // Today's target says nothing about last year, and an unfinished month is still missing its costs.
      overTarget: columns.map(
        (c, i) => target !== null && c.kind !== "prevYear" && c.months[c.months.length - 1] <= input.flagUntil && isAbove(sectionCells[i].share, target)
      ),
    };
    const purchases = own.filter((r) => isPurchase(r.info?.sortCode));
    if (section.id !== FOOD_SECTION || purchases.length === 0 || purchases.length === own.length) return { ...total, accounts: ordered, subtotal: null };
    return {
      ...total,
      accounts: [...accounts.filter((a) => isPurchase(a.sortCode)), ...accounts.filter((a) => !isPurchase(a.sortCode))],
      subtotal: { count: purchases.length, cells: cells(addColumns(purchases.map((r) => r.amounts), width), sign) },
    };
  });

  return {
    month: input.month,
    view: input.view,
    columns: columns.map((c, i) => ({ ...c, hasData: hasData[i] })),
    sections,
    totals: {
      revenue: cells(revenue, 1),
      expenses: cells(profit.map((p, i) => p - revenue[i]), -1),
      profit: cells(profit, 1),
    },
  };
}
