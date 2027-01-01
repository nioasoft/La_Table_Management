import { and, asc, desc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";

import { database } from "@/db";
import {
  hashavshevetCompany,
  hashavshevetReport,
  pnlAccount,
  pnlAccountSetting,
  pnlCell,
  pnlMovement,
  pnlOutsideCheck,
  pnlRefresh,
  pnlRentRule,
  pnlSection,
  pnlSectionTarget,
  pnlSortCodeMap,
} from "@/db/schema";
import { sectionResolver, type ReportInput, type SectionInfo } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import type { PnlCompany, PnlRefreshStore, RefreshSummary } from "@/lib/pnl/refresh";
import type { RentRule } from "@/lib/pnl/rent";
import type { PnlAccountSetting, PnlCellSetting, PnlOutsideCheck, PnlRentRulePatch, PnlSectionTarget, PnlSortCodeSection } from "@/schemas/pnl";

/**
 * Persistence of the P&L report. Callers check the P&L permission; every query is scoped to one company.
 * Times are written from here, not with now(): the columns have no timezone and are read back as UTC.
 */

/** Postgres takes 65,535 parameters per statement; a movement uses 11. */
const INSERT_CHUNK = 2000;
/** The route is killed after 5 minutes, so an older "running" row is a leftover, not a refresh. */
const STALE_REFRESH_MS = 10 * 60_000;

const inChunks = <T>(rows: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(rows.length / INSERT_CHUNK) }, (_, i) => rows.slice(i * INSERT_CHUNK, (i + 1) * INSERT_CHUNK));

const companyFields = {
  id: hashavshevetCompany.id,
  fileName: hashavshevetCompany.fileName,
  nameHe: hashavshevetCompany.nameHe,
};

export async function getPnlCompany(companyId: string): Promise<PnlCompany | null> {
  const [row] = await database
    .select(companyFields)
    .from(hashavshevetCompany)
    .where(and(eq(hashavshevetCompany.id, companyId), eq(hashavshevetCompany.pnlEnabled, true)))
    .limit(1);
  return row ?? null;
}

async function releaseStaleRefresh(companyId: string): Promise<void> {
  await database
    .update(pnlRefresh)
    .set({ status: "failed", error: pnlCopy.refreshTimedOut, finishedAt: new Date() })
    .where(
      and(
        eq(pnlRefresh.companyId, companyId),
        eq(pnlRefresh.status, "running"),
        lt(pnlRefresh.startedAt, new Date(Date.now() - STALE_REFRESH_MS))
      )
    );
}

export const pnlRefreshStore: PnlRefreshStore = {
  getCompany: getPnlCompany,

  async getReport(code) {
    const [row] = await database.select().from(hashavshevetReport).where(eq(hashavshevetReport.code, code)).limit(1);
    return row ? { encryptReportData: row.encryptReportData, paramsData: row.paramsData } : null;
  },

  async startRefresh(companyId, userId) {
    await releaseStaleRefresh(companyId);
    const [row] = await database
      .insert(pnlRefresh)
      .values({ companyId, status: "running", startedBy: userId, startedAt: new Date() })
      .onConflictDoNothing()
      .returning({ id: pnlRefresh.id });
    return row?.id ?? null;
  },

  async knownAccounts(companyId) {
    const rows = await database
      .select({ accountKey: pnlAccount.accountKey, sortCode: pnlAccount.sortCode })
      .from(pnlAccount)
      .where(eq(pnlAccount.companyId, companyId));
    return new Map(rows.map((r) => [r.accountKey, r.sortCode]));
  },

  async mappedSortCodes(companyId) {
    const rows = await database
      .select({ sortCode: pnlSortCodeMap.sortCode })
      .from(pnlSortCodeMap)
      .where(eq(pnlSortCodeMap.companyId, companyId));
    return new Set(rows.map((r) => r.sortCode));
  },

  async saveRefresh({ refreshId, companyId, years, movements, accounts, summary }) {
    await database.transaction(async (tx) => {
      const months = years.flatMap((y) => Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`));
      await tx.delete(pnlMovement).where(and(eq(pnlMovement.companyId, companyId), inArray(pnlMovement.month, months)));
      for (const chunk of inChunks(movements)) {
        await tx.insert(pnlMovement).values(
          chunk.map((m) => ({
            companyId,
            refreshId,
            accountKey: m.accountKey,
            month: m.month,
            valueDate: m.valueDate,
            docDate: m.docDate,
            docType: m.docType,
            reference1: m.reference1,
            reference2: m.reference2,
            details: m.details,
            counterKey: m.counterKey,
            counterName: m.counterName,
            amount: m.amount.toFixed(2),
          }))
        );
      }
      await tx
        .insert(pnlAccount)
        .values(accounts.map((a) => ({ companyId, accountKey: a.accountKey, name: a.name, sortCode: a.sortCode })))
        .onConflictDoUpdate({
          target: [pnlAccount.companyId, pnlAccount.accountKey],
          set: { name: sql`excluded.name`, sortCode: sql`excluded.sort_code`, updatedAt: new Date() },
        });
      await tx
        .update(pnlRefresh)
        .set({ status: "ok", finishedAt: new Date(), years, movementCount: movements.length, accountCount: accounts.length, summary })
        .where(eq(pnlRefresh.id, refreshId));
    });
  },

  async failRefresh(refreshId, message) {
    await database
      .update(pnlRefresh)
      .set({ status: "failed", error: message, finishedAt: new Date() })
      .where(eq(pnlRefresh.id, refreshId));
  },
};

export interface PnlCompanyStatus {
  id: string;
  nameHe: string;
  /** Last successful refresh. */
  refreshedAt: Date | null;
  summary: RefreshSummary | null;
  /** Set only when the last refresh failed. */
  refreshError: string | null;
}

export async function listPnlCompanies(): Promise<PnlCompanyStatus[]> {
  const companies = await database
    .select(companyFields)
    .from(hashavshevetCompany)
    .where(eq(hashavshevetCompany.pnlEnabled, true))
    .orderBy(asc(hashavshevetCompany.nameHe));
  // The latest refresh of each outcome, per company.
  const latest = await database
    .selectDistinctOn([pnlRefresh.companyId, pnlRefresh.status])
    .from(pnlRefresh)
    .orderBy(pnlRefresh.companyId, pnlRefresh.status, desc(pnlRefresh.startedAt));

  return companies.map(({ id, nameHe }) => {
    const ok = latest.find((r) => r.companyId === id && r.status === "ok");
    const failed = latest.find((r) => r.companyId === id && r.status === "failed");
    const failedLast = failed && (!ok || failed.startedAt > ok.startedAt);
    return {
      id,
      nameHe,
      refreshedAt: ok?.finishedAt ?? null,
      summary: ok?.summary ?? null,
      refreshError: failedLast ? failed.error : null,
    };
  });
}

/** Every section, with the company's own target for it. */
async function listSections(companyId: string): Promise<SectionInfo[]> {
  const rows = await database
    .select({ section: pnlSection, maxShare: pnlSectionTarget.maxShare })
    .from(pnlSection)
    .leftJoin(pnlSectionTarget, and(eq(pnlSectionTarget.sectionId, pnlSection.id), eq(pnlSectionTarget.companyId, companyId)))
    .orderBy(asc(pnlSection.position));
  return rows.map(({ section: { nameHe, ...section }, maxShare }) => ({
    ...section,
    name: nameHe,
    target: maxShare === null ? null : Number(maxShare),
  }));
}

const listAccounts = (companyId: string) =>
  database
    .select({
      accountKey: pnlAccount.accountKey,
      name: pnlAccount.name,
      sortCode: pnlAccount.sortCode,
      displayName: pnlAccountSetting.displayName,
      sectionId: pnlAccountSetting.sectionId,
    })
    .from(pnlAccount)
    .leftJoin(
      pnlAccountSetting,
      and(eq(pnlAccountSetting.companyId, pnlAccount.companyId), eq(pnlAccountSetting.accountKey, pnlAccount.accountKey))
    )
    .where(eq(pnlAccount.companyId, companyId))
    .orderBy(asc(pnlAccount.sortCode), asc(pnlAccount.name));

const listSortCodeSections = (companyId: string) =>
  database
    .select({ sortCode: pnlSortCodeMap.sortCode, sectionId: pnlSortCodeMap.sectionId })
    .from(pnlSortCodeMap)
    .where(eq(pnlSortCodeMap.companyId, companyId))
    .orderBy(asc(pnlSortCodeMap.sortCode));

const listRentRules = (companyId: string): Promise<RentRule[]> =>
  database
    .select({
      accountKey: pnlRentRule.accountKey,
      fromMonth: pnlRentRule.fromMonth,
      parts: pnlRentRule.parts,
      fillMissing: pnlRentRule.fillMissing,
    })
    .from(pnlRentRule)
    .where(eq(pnlRentRule.companyId, companyId))
    .orderBy(asc(pnlRentRule.accountKey), desc(pnlRentRule.fromMonth));

/** Everything the report engine needs, for the given months only. */
export async function loadReportSource(companyId: string, months: string[]): Promise<Omit<ReportInput, "month" | "view" | "flagUntil">> {
  const [sections, codes, accounts, rentRules, amounts, settings] = await Promise.all([
    listSections(companyId),
    listSortCodeSections(companyId),
    listAccounts(companyId),
    listRentRules(companyId),
    database
      .select({
        accountKey: pnlMovement.accountKey,
        month: pnlMovement.month,
        amount: sql<string>`sum(${pnlMovement.amount})`,
      })
      .from(pnlMovement)
      .where(and(eq(pnlMovement.companyId, companyId), inArray(pnlMovement.month, months)))
      .groupBy(pnlMovement.accountKey, pnlMovement.month),
    database
      .select()
      .from(pnlCell)
      .where(and(eq(pnlCell.companyId, companyId), inArray(pnlCell.month, months))),
  ]);
  return {
    sections,
    sortCodeSections: new Map(codes.map((c) => [c.sortCode, c.sectionId])),
    accounts,
    rentRules,
    amounts: amounts.map((a) => ({ ...a, amount: Number(a.amount) })),
    settings: settings.map(({ accountKey, month, manualAmount, checked, problem, note, ledgerAmount }) => ({
      accountKey,
      month,
      checked,
      problem,
      note,
      manualAmount: manualAmount === null ? null : Number(manualAmount),
      ledgerAmount: Number(ledgerAmount),
    })),
  };
}

export interface PnlMovementRow {
  id: number;
  accountKey: string;
  valueDate: string;
  docDate: string;
  reference1: string | null;
  reference2: string | null;
  details: string | null;
  /** The other side of the entry: its name, or its key when it has none. */
  counterAccount: string | null;
  amount: number;
}

/** The accounts the report shows under a section. */
export async function sectionAccountKeys(companyId: string, sectionId: string): Promise<string[]> {
  const [sections, codes, accounts] = await Promise.all([listSections(companyId), listSortCodeSections(companyId), listAccounts(companyId)]);
  const sectionOf = sectionResolver({ sections, sortCodeSections: new Map(codes.map((c) => [c.sortCode, c.sectionId])) });
  return accounts.filter((a) => sectionOf(a).id === sectionId).map((a) => a.accountKey);
}

export async function loadMovements(
  companyId: string,
  accountKeys: readonly string[],
  { from, to }: { from: string; to: string }
): Promise<PnlMovementRow[]> {
  if (accountKeys.length === 0) return [];
  const rows = await database
    .select({
      id: pnlMovement.id,
      accountKey: pnlMovement.accountKey,
      valueDate: pnlMovement.valueDate,
      docDate: pnlMovement.docDate,
      reference1: pnlMovement.reference1,
      reference2: pnlMovement.reference2,
      details: pnlMovement.details,
      counterKey: pnlMovement.counterKey,
      counterName: pnlMovement.counterName,
      amount: pnlMovement.amount,
    })
    .from(pnlMovement)
    .where(
      and(
        eq(pnlMovement.companyId, companyId),
        inArray(pnlMovement.accountKey, [...accountKeys]),
        gte(pnlMovement.month, from),
        lte(pnlMovement.month, to)
      )
    )
    .orderBy(asc(pnlMovement.valueDate), asc(pnlMovement.id));
  return rows.map(({ counterKey, counterName, ...r }) => ({ ...r, counterAccount: counterName ?? counterKey, amount: Number(r.amount) }));
}

export interface PnlSettings {
  sections: SectionInfo[];
  /** Every code the company uses; null = no section yet. */
  sortCodes: Array<{ sortCode: number; sectionId: string | null }>;
  accounts: Awaited<ReturnType<typeof listAccounts>>;
  /** Newest first within each account. */
  rentRules: RentRule[];
}

export async function loadPnlSettings(companyId: string): Promise<PnlSettings> {
  const [sections, mapped, accounts, rentRules] = await Promise.all([
    listSections(companyId),
    listSortCodeSections(companyId),
    listAccounts(companyId),
    listRentRules(companyId),
  ]);
  const sectionOf = new Map(mapped.map((m) => [m.sortCode, m.sectionId]));
  const used = [...new Set(accounts.flatMap((a) => (a.sortCode === null ? [] : [a.sortCode])))].sort((a, b) => a - b);
  return { sections, accounts, rentRules, sortCodes: used.map((sortCode) => ({ sortCode, sectionId: sectionOf.get(sortCode) ?? null })) };
}

async function sectionExists(id: string): Promise<boolean> {
  const rows = await database.select({ id: pnlSection.id }).from(pnlSection).where(eq(pnlSection.id, id)).limit(1);
  return rows.length > 0;
}

/** false = no such section. */
export async function saveSortCodeSection(companyId: string, setting: PnlSortCodeSection, userId: string): Promise<boolean> {
  const { sortCode, sectionId } = setting;
  if (!(await sectionExists(sectionId))) return false;
  await database
    .insert(pnlSortCodeMap)
    .values({ companyId, sortCode, sectionId, updatedBy: userId })
    .onConflictDoUpdate({
      target: [pnlSortCodeMap.companyId, pnlSortCodeMap.sortCode],
      set: { sectionId, updatedBy: userId, updatedAt: new Date() },
    });
  return true;
}

/** null removes the target. false = no such section. */
export async function saveSectionTarget(companyId: string, setting: PnlSectionTarget, userId: string): Promise<boolean> {
  const { sectionId, maxShare } = setting;
  if (!(await sectionExists(sectionId))) return false;
  if (maxShare === null) {
    await database.delete(pnlSectionTarget).where(and(eq(pnlSectionTarget.companyId, companyId), eq(pnlSectionTarget.sectionId, sectionId)));
    return true;
  }
  const values = { maxShare: maxShare.toFixed(4), updatedBy: userId, updatedAt: new Date() };
  await database
    .insert(pnlSectionTarget)
    .values({ companyId, sectionId, ...values })
    .onConflictDoUpdate({ target: [pnlSectionTarget.companyId, pnlSectionTarget.sectionId], set: values });
  return true;
}

async function accountExists(companyId: string, accountKey: string): Promise<boolean> {
  const rows = await database
    .select({ accountKey: pnlAccount.accountKey })
    .from(pnlAccount)
    .where(and(eq(pnlAccount.companyId, companyId), eq(pnlAccount.accountKey, accountKey)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Saves Reut's layer on one amount, tied to what the ledger says right now.
 * Nothing left in it removes the row. false = the company has no such account.
 */
export async function saveCell(companyId: string, setting: PnlCellSetting, userId: string): Promise<boolean> {
  const { accountKey, month, manualAmount, checked, problem, note } = setting;
  if (!(await accountExists(companyId, accountKey))) return false;
  if (manualAmount === null && !checked && !problem && note === null) {
    await database
      .delete(pnlCell)
      .where(and(eq(pnlCell.companyId, companyId), eq(pnlCell.accountKey, accountKey), eq(pnlCell.month, month)));
    return true;
  }
  const [{ ledgerAmount }] = await database
    .select({ ledgerAmount: sql<string>`coalesce(sum(${pnlMovement.amount}), 0)` })
    .from(pnlMovement)
    .where(and(eq(pnlMovement.companyId, companyId), eq(pnlMovement.accountKey, accountKey), eq(pnlMovement.month, month)));
  const values = { manualAmount: manualAmount?.toFixed(2) ?? null, checked, problem, note, ledgerAmount, updatedBy: userId, updatedAt: new Date() };
  await database
    .insert(pnlCell)
    .values({ companyId, accountKey, month, ...values })
    .onConflictDoUpdate({ target: [pnlCell.companyId, pnlCell.accountKey, pnlCell.month], set: values });
  return true;
}

/** The sections Reut ticked for the month. */
export async function listOutsideChecks(companyId: string, month: string): Promise<string[]> {
  const rows = await database
    .select({ sectionId: pnlOutsideCheck.sectionId })
    .from(pnlOutsideCheck)
    .where(and(eq(pnlOutsideCheck.companyId, companyId), eq(pnlOutsideCheck.month, month)));
  return rows.map((r) => r.sectionId);
}

export async function saveOutsideCheck(companyId: string, { sectionId, month, checked }: PnlOutsideCheck, userId: string): Promise<void> {
  if (checked) {
    await database.insert(pnlOutsideCheck).values({ companyId, sectionId, month, checkedBy: userId, checkedAt: new Date() }).onConflictDoNothing();
    return;
  }
  await database
    .delete(pnlOutsideCheck)
    .where(and(eq(pnlOutsideCheck.companyId, companyId), eq(pnlOutsideCheck.sectionId, sectionId), eq(pnlOutsideCheck.month, month)));
}

/** No parts removes the rule. false = the company has no such account, or no such income account. */
export async function saveRentRule(companyId: string, rule: PnlRentRulePatch, userId: string): Promise<boolean> {
  const { accountKey, fromMonth, parts, fillMissing } = rule;
  if (parts === null) {
    await database
      .delete(pnlRentRule)
      .where(and(eq(pnlRentRule.companyId, companyId), eq(pnlRentRule.accountKey, accountKey), eq(pnlRentRule.fromMonth, fromMonth)));
    return true;
  }
  const keys = [...new Set([accountKey, ...parts.flatMap((p) => (p.kind === "fixed" ? [] : (p.base ?? [])))])];
  const known = await database
    .select({ accountKey: pnlAccount.accountKey })
    .from(pnlAccount)
    .where(and(eq(pnlAccount.companyId, companyId), inArray(pnlAccount.accountKey, keys)));
  if (known.length !== keys.length) return false;
  const values = { parts, fillMissing, updatedBy: userId, updatedAt: new Date() };
  await database
    .insert(pnlRentRule)
    .values({ companyId, accountKey, fromMonth, ...values })
    .onConflictDoUpdate({ target: [pnlRentRule.companyId, pnlRentRule.accountKey, pnlRentRule.fromMonth], set: values });
  return true;
}

/** false = the company has no such account, or no such section. */
export async function saveAccountSetting(companyId: string, setting: PnlAccountSetting, userId: string): Promise<boolean> {
  const { accountKey, displayName, sectionId } = setting;
  if (!(await accountExists(companyId, accountKey)) || (sectionId !== null && !(await sectionExists(sectionId)))) return false;
  await database
    .insert(pnlAccountSetting)
    .values({ companyId, accountKey, displayName, sectionId, updatedBy: userId })
    .onConflictDoUpdate({
      target: [pnlAccountSetting.companyId, pnlAccountSetting.accountKey],
      set: { displayName, sectionId, updatedBy: userId, updatedAt: new Date() },
    });
  return true;
}
