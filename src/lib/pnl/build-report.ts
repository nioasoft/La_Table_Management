import { departmentOf, LABOR_SECTION, type Department } from "./departments";
import { flagOf, historyOf, isWaterAccount, type CellFlag } from "./flags";
import { reportColumns, type ColumnSpec, type ReportView } from "./months";
import { rentFlag, rentOf, ruleFor, type RentCalculation, type RentRule, type RentTerm } from "./rent";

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
  /** The leases' terms. An account without any keeps the general rules. */
  rentRules?: readonly RentRule[];
}

export interface Cell {
  amount: number;
  /** Share of the column's revenue, 0–1. null when the cell or the column's revenue is zero. */
  share: number | null;
}

/** What still waits for Reut, loudest first. */
export const OPEN_FLAGS = ["problem", "missing", "offRent", "jump"] as const;
export type OpenFlag = (typeof OPEN_FLAGS)[number];

/** A month's amount of one account, with what Reut should know about it. Amounts are in the shown sign. */
export interface AccountCell extends Cell {
  /** Red, yellow, blue, green, grey on the screen. */
  mark: CellFlag | "offRent" | "problem" | "manual" | "calculated" | "checked" | null;
  /** What Hashavshevet says. */
  ledger: number;
  note: string | null;
  /** A manual amount the ledger has since replaced. */
  replaced: number | null;
  /** What the lease says it should be. null = no terms for this month, or no income to take a percent from. */
  rent: RentCalculation | null;
}

export interface ReportAccount {
  accountKey: string;
  name: string;
  /** Hashavshevet's name, only when the shown one differs. */
  originalName: string | null;
  sortCode: number | null;
  /** The department line it sits under. */
  groupId: string | null;
  /** The lease's terms in the report month. */
  rentTerms: RentTerm[] | null;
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

/**
 * The ledger with Reut's manual amounts in place, wherever the ledger is still what she saw,
 * and with the calculated rent where she asked for it and nothing was booked yet.
 */
class Amounts {
  private readonly ledger = new Map<string, number>();
  private readonly settings: Map<string, CellSetting>;
  /** Months somebody posted to. */
  private readonly posted = new Set<string>();
  private readonly income: string[];
  private readonly names: Map<string, string>;
  private readonly rentRules: readonly RentRule[];
  private readonly flagUntil: string;

  constructor(input: ReportInput) {
    const { amounts, settings } = input;
    const sectionOf = sectionResolver(input);
    const kindOf = new Map(input.accounts.map((a) => [a.accountKey, sectionOf(a).kind]));
    this.income = input.accounts.filter((a) => kindOf.get(a.accountKey) === "revenue").map((a) => a.accountKey);
    this.names = new Map(input.accounts.map((a) => [a.accountKey, a.displayName ?? a.name]));
    // Rent is a cost: an account that became income, or left the report, has nothing to compare.
    this.rentRules = (input.rentRules ?? []).filter((r) => !["revenue", "excluded"].includes(kindOf.get(r.accountKey) ?? "excluded"));
    this.flagUntil = input.flagUntil;
    this.settings = new Map(settings.map((s) => [cellId(s.accountKey, s.month), s]));
    for (const a of amounts) {
      const id = cellId(a.accountKey, a.month);
      this.ledger.set(id, (this.ledger.get(id) ?? 0) + toAgorot(a.amount));
      if (a.amount !== 0) this.posted.add(a.month);
    }
  }

  ledgerOf = (accountKey: string, month: string): number => this.ledger.get(cellId(accountKey, month)) ?? 0;

  settingOf(accountKey: string, month: string): (CellSetting & { current: boolean }) | null {
    const setting = this.settings.get(cellId(accountKey, month));
    return setting ? { ...setting, current: toAgorot(setting.ledgerAmount) === this.ledgerOf(accountKey, month) } : null;
  }

  shown(accountKey: string, month: string): number {
    const setting = this.settingOf(accountKey, month);
    if (setting?.current && setting.manualAmount !== null) return toAgorot(setting.manualAmount);
    return this.calculated(accountKey, month) ?? this.ledgerOf(accountKey, month);
  }

  get rentAccounts(): string[] {
    return this.rentRules.map((r) => r.accountKey);
  }

  rentTerms(accountKey: string, month: string): RentTerm[] | null {
    const nameOf = (key: string) => this.names.get(key) ?? key;
    return ruleFor(this.rentRules, accountKey, month)?.parts.map((p) => ({ ...p, baseNames: p.kind === "fixed" ? null : (p.base?.map(nameOf) ?? null) })) ?? null;
  }

  /** What the lease says, over the months of one column. Agorot, a cost as a positive number. */
  rent(accountKey: string, months: readonly string[]): (RentCalculation & { agorot: number }) | null {
    const results = months.map((month) => {
      const terms = this.posted.has(month) ? this.rentTerms(accountKey, month) : null;
      const incomeOf = (base: string[] | null) =>
        this.income.filter((key) => base === null || base.includes(key)).reduce((sum, key) => sum + this.shown(key, month), 0);
      const parts = terms && rentOf(terms, incomeOf);
      return terms && parts && parts.map((p, i) => ({ ...p, term: terms[i] }));
    });
    // A sum with a month left out would read as a deviation.
    if (results.some((r) => r === null)) return null;
    const parts = results.flatMap((r) => r ?? []);
    const agorot = parts.reduce((sum, p) => sum + p.amount, 0);
    return {
      agorot,
      expected: toShekels(agorot),
      parts: months.length > 1 ? [] : parts.map(({ term, income, amount }) => ({ term, income: income === null ? null : toShekels(income), amount: toShekels(amount) })),
    };
  }

  /** The rent that stands in for a missing invoice, in Hashavshevet's sign. Her say on the empty month comes first. */
  calculated(accountKey: string, month: string): number | null {
    if (month > this.flagUntil || this.ledgerOf(accountKey, month) !== 0 || !ruleFor(this.rentRules, accountKey, month)?.fillMissing) return null;
    const setting = this.settingOf(accountKey, month);
    if (setting?.current && (setting.manualAmount !== null || setting.checked || setting.problem)) return null;
    const rent = this.rent(accountKey, [month]);
    return rent && -rent.agorot;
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
  marks: Array<Pick<AccountCell, "mark" | "note" | "rent"> & { ledger: number; replaced: number | null }>;
  rentTerms: RentTerm[] | null;
}

function markOf(input: ReportInput, amounts: Amounts, row: Pick<Row, "accountKey" | "info" | "section">, month: string): Row["marks"][number] {
  const { accountKey, section } = row;
  const ledger = amounts.ledgerOf(accountKey, month);
  const setting = amounts.settingOf(accountKey, month);
  const manual = setting?.manualAmount ?? null;
  const rent = amounts.rent(accountKey, [month]);
  const own = { ledger, note: setting?.note ?? null, replaced: manual !== null && !setting?.current ? toAgorot(manual) : null, rent };
  if (manual !== null && setting?.current) return { ...own, mark: "manual" };
  if (amounts.calculated(accountKey, month) !== null) return { ...own, mark: "calculated" };
  // Year-end entries are irregular by nature.
  if (month > input.flagUntil || section.kind === "finance") return { ...own, mark: null };
  const history = historyOf(month).map((m) => amounts.shown(accountKey, m));
  const flag = rent
    ? rentFlag(-ledger, rent.agorot)
    : flagOf(ledger, history, {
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
  const keys = [...new Set([...[...input.amounts, ...input.settings].map((a) => a.accountKey), ...amounts.rentAccounts])].filter(
    (key) => sectionOf(infoOf.get(key)).kind !== "excluded"
  );
  const sums = new Map(
    keys.map((key) => [key, columns.map((c) => c.months.reduce((sum, month) => sum + amounts.shown(key, month), 0))])
  );
  const hasData = columns.map((_, i) => [...sums.values()].some((row) => row[i] !== 0));
  const rows = keys.map((accountKey): Row => {
    const info = infoOf.get(accountKey);
    const row = { accountKey, info, section: sectionOf(info), amounts: sums.get(accountKey) ?? [], rentTerms: amounts.rentTerms(accountKey, input.month) };
    return {
      ...row,
      // A month nobody posted to is not a month with everything missing.
      marks: columns.map((c, i) =>
        c.kind === "month" && hasData[i] ? markOf(input, amounts, row, c.months[0]) : { ...NO_MARK, ledger: row.amounts[i], rent: amounts.rent(accountKey, c.months) }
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
    const accounts = own.map(({ accountKey, info, amounts, marks, rentTerms }): ReportAccount => {
      const original = info?.name ?? accountKey;
      const name = info?.displayName ?? original;
      return {
        accountKey,
        name,
        originalName: name === original ? null : original,
        sortCode: info?.sortCode ?? null,
        groupId: section.id === LABOR_SECTION ? (departmentOf(original)?.id ?? null) : null,
        rentTerms,
        cells: cells(amounts, sign).map((cell, i) => ({
          ...cell,
          ...marks[i],
          ledger: toShekels(sign * marks[i].ledger),
          rent: marks[i].rent && { expected: marks[i].rent.expected, parts: marks[i].rent.parts },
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
