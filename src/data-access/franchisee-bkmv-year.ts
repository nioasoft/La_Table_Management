/**
 * Data Access Layer for Franchisee BKMV Year
 *
 * Handles year-based archiving of BKMV monthly data per franchisee.
 * New uploads merge months into existing year data (last-write-wins).
 */

import { database } from "@/db";
import {
  franchiseeBkmvYear,
  uploadedFile,
  type FranchiseeBkmvYear,
} from "@/db/schema";
import { eq, and, gte, lte, inArray, sql } from "drizzle-orm";
import { getLiveBkmvFileMonths, flagSessionsStaleForMonths } from "@/data-access/bkmv-archive-ownership";
import {
  type BankCredit,
  type FileSupplierData,
  type MonthlyBreakdown,
  groupMonthlyBreakdownByYear,
  aggregateSupplierMatchesFromBreakdown,
  getAmountForPeriod,
  getBankCreditsForPeriod,
  mergeMonthlyBreakdown,
  changedMonths,
  changedSupplierIds,
  changedFileSuppliers,
  archiveMonthOwners,
  monthTxnCounts,
} from "@/lib/bkmvdata-parser";

type SupplierMatchEntry = {
  bkmvName: string;
  amount: number;
  transactionCount: number;
  matchedSupplierId: string | null;
  matchedSupplierName: string | null;
};

interface UpsertResult {
  skipped: boolean;
  merged: boolean;
  reason?: "year_complete";
  record?: FranchiseeBkmvYear;
  /** Month keys ("YYYY-MM") whose data actually differs from what was stored. */
  changedMonths: string[];
  /** Suppliers whose amount differs in those months; null = can't tell, assume all. */
  changedSuppliers: string[] | null;
}

/**
 * Extract which months (1-12) are covered in a MonthlyBreakdown for a specific year
 */
function extractMonthsCovered(
  breakdown: MonthlyBreakdown,
  year: number
): number[] {
  const months = new Set<number>();
  for (const key of Object.keys(breakdown)) {
    const [y, m] = key.split("-").map(Number);
    if (y === year && m >= 1 && m <= 12) {
      months.add(m);
    }
  }
  return Array.from(months).sort((a, b) => a - b);
}

/**
 * Upsert BKMV year data for a single year.
 * If the year already exists, merges new months into existing data (last-write-wins).
 * forceOverwrite = true replaces the entire year data without merging.
 */
export async function upsertBkmvYearData(
  franchiseeId: string,
  year: number,
  monthlyBreakdown: MonthlyBreakdown,
  supplierMatches: SupplierMatchEntry[] | null,
  sourceFileId: string | null,
  opts?: { forceOverwrite?: boolean }
): Promise<UpsertResult> {
  return database.transaction((tx) =>
    upsertBkmvYearDataIn(tx, franchiseeId, year, monthlyBreakdown, supplierMatches, sourceFileId, opts)
  );
}

async function upsertBkmvYearDataIn(
  tx: Parameters<Parameters<typeof database.transaction>[0]>[0],
  franchiseeId: string,
  year: number,
  monthlyBreakdown: MonthlyBreakdown,
  supplierMatches: SupplierMatchEntry[] | null,
  sourceFileId: string | null,
  opts?: { forceOverwrite?: boolean }
): Promise<UpsertResult> {
  // Check if year already exists and is complete. Locked: with two edits at
  // once, the second must diff against what the first wrote, or the first
  // one's supplier is overwritten without being reported as changed.
  const existing = await tx
    .select()
    .from(franchiseeBkmvYear)
    .where(
      and(
        eq(franchiseeBkmvYear.franchiseeId, franchiseeId),
        eq(franchiseeBkmvYear.year, year)
      )
    )
    .limit(1)
    .for("update");

  // Which months this upload actually changes — computed against the stored
  // data BEFORE merging. Callers use it to avoid reacting to the months a
  // cumulative מבנה אחיד file merely repeats.
  const existingBreakdown =
    (existing[0]?.monthlyBreakdown as MonthlyBreakdown) || undefined;
  const monthsChanged = changedMonths(existingBreakdown, monthlyBreakdown);
  if (opts?.forceOverwrite && existingBreakdown) {
    // Full replacement also drops months the new file doesn't cover — a change too.
    for (const month of Object.keys(existingBreakdown)) {
      if (!(month in monthlyBreakdown)) monthsChanged.push(month);
    }
    monthsChanged.sort();
  }

  // Every supplier's comparison row links to the year's latest source file, so
  // a different file changes all of them even where the amounts are equal.
  const sameSource = !!sourceFileId && existing[0]?.latestSourceFileId === sourceFileId;
  const changedSuppliers = sameSource
    ? changedSupplierIds(existingBreakdown, monthlyBreakdown, monthsChanged)
    : null;

  // If year exists: merge new months into existing data (last-write-wins)
  // forceOverwrite = true means full replacement (no merge)
  if (existing.length > 0 && !opts?.forceOverwrite) {
    monthlyBreakdown = mergeMonthlyBreakdown(existingBreakdown ?? {}, monthlyBreakdown);
    // Re-aggregate supplier matches from merged breakdown
    supplierMatches = aggregateSupplierMatchesFromBreakdown(monthlyBreakdown);
  }

  const monthsCovered = extractMonthsCovered(monthlyBreakdown, year);
  const monthCount = monthsCovered.length;
  const isComplete = monthCount === 12;

  // Build source file IDs array
  let sourceFileIds: string[] = [];
  if (existing.length > 0 && existing[0].sourceFileIds) {
    sourceFileIds = existing[0].sourceFileIds as string[];
  }
  if (sourceFileId && !sourceFileIds.includes(sourceFileId)) {
    sourceFileIds.push(sourceFileId);
  }

  const id = existing.length > 0 ? existing[0].id : crypto.randomUUID();

  if (existing.length > 0) {
    // Update existing record
    const [updated] = await tx
      .update(franchiseeBkmvYear)
      .set({
        monthlyBreakdown: sql`${JSON.stringify(monthlyBreakdown)}::jsonb`,
        supplierMatches: supplierMatches
          ? sql`${JSON.stringify(supplierMatches)}::jsonb`
          : null,
        monthCount,
        monthsCovered: sql`${JSON.stringify(monthsCovered)}::jsonb`,
        isComplete,
        latestSourceFileId: sourceFileId,
        sourceFileIds: sql`${JSON.stringify(sourceFileIds)}::jsonb`,
        updatedAt: new Date(),
      })
      .where(eq(franchiseeBkmvYear.id, existing[0].id))
      .returning();

    return {
      skipped: false,
      merged: existing.length > 0,
      record: updated,
      changedMonths: monthsChanged,
      changedSuppliers,
    };
  } else {
    // Insert new record
    const [inserted] = await tx
      .insert(franchiseeBkmvYear)
      .values({
        id,
        franchiseeId,
        year,
        monthlyBreakdown: sql`${JSON.stringify(monthlyBreakdown)}::jsonb`,
        supplierMatches: supplierMatches
          ? sql`${JSON.stringify(supplierMatches)}::jsonb`
          : null,
        monthCount,
        monthsCovered: sql`${JSON.stringify(monthsCovered)}::jsonb`,
        isComplete,
        latestSourceFileId: sourceFileId,
        sourceFileIds: sql`${JSON.stringify(sourceFileIds)}::jsonb`,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    return {
      skipped: false,
      merged: false,
      record: inserted,
      changedMonths: monthsChanged,
      changedSuppliers,
    };
  }
}

/**
 * Process a full MonthlyBreakdown, split by year, and upsert each year.
 * Returns summary of which years were updated vs skipped.
 *
 * Archive ownership (src/lib/bkmvdata/archive-ownership.ts) is enforced here so
 * every writer — uploads, reprocess, review edits, scripts — obeys it: a
 * rejected file never writes, a stray sliver of a month never replaces a full
 * one, and months a NEWER live file owns stay with it (`ownedByNewer`).
 * Before this, a stray month or an older file overwrote whole archive months
 * (קינג קונג רעננה Sep 2025: ₪4.26M → ₪3,835 from a 2026 file).
 *
 * Every supplier's session is flagged stale, unless the caller passes `edit`:
 * the source file's stored result before and after this edit. Pass it only when
 * nothing else about the file changes (its status decides whether sessions read
 * it at all). Even then, any doubt flags every supplier.
 */
export async function upsertFromFullBreakdown(
  franchiseeId: string,
  monthlyBreakdown: MonthlyBreakdown | undefined,
  supplierMatches: SupplierMatchEntry[] | null,
  sourceFileId: string | null,
  opts?: {
    forceOverwrite?: boolean;
    skipStaleMarking?: boolean;
    edit?: { before: FileSupplierData; after: FileSupplierData };
  }
): Promise<{
  updated: number[];
  skipped: number[];
  merged: number[];
  changedMonths: string[];
  ownedByNewer: string[];
}> {
  const nothing = { updated: [], skipped: [], merged: [], changedMonths: [], ownedByNewer: [] };
  if (!monthlyBreakdown || Object.keys(monthlyBreakdown).length === 0) return nothing;

  let ownedByNewer: string[] = [];
  const fileBreakdown = monthlyBreakdown;
  if (sourceFileId) {
    const [source] = await database
      .select({ status: uploadedFile.processingStatus, createdAt: uploadedFile.createdAt })
      .from(uploadedFile)
      .where(eq(uploadedFile.id, sourceFileId))
      .limit(1);
    if (source?.status === "rejected") return nothing;
    if (source) {
      const others = await getLiveBkmvFileMonths(franchiseeId, sourceFileId);
      const owners = archiveMonthOwners([
        ...others,
        { id: sourceFileId, createdAt: source.createdAt, monthTxns: monthTxnCounts(monthlyBreakdown) },
      ]);
      const createdAt = new Map(others.map((f) => [f.id, f.createdAt]));
      const months = Object.keys(monthlyBreakdown);
      ownedByNewer = months
        .filter((m) => {
          const owner = owners.get(m);
          return owner && owner !== sourceFileId && createdAt.get(owner)! > source.createdAt;
        })
        .sort();
      const breakdown = monthlyBreakdown;
      monthlyBreakdown = Object.fromEntries(
        months.filter((m) => owners.get(m) === sourceFileId).map((m) => [m, breakdown[m]])
      );
    }
  }
  if (Object.keys(monthlyBreakdown).length === 0) return { ...nothing, ownedByNewer };

  const byYear = groupMonthlyBreakdownByYear(monthlyBreakdown);
  const updated: number[] = [];
  const skipped: number[] = [];
  const merged: number[] = [];
  const monthsChanged: string[] = [];
  // null = flag every supplier. Starts from what changed in the file itself,
  // which a session reads when the archive has nothing for its supplier; for the
  // same reason a month of the file that stays out of the archive flags all.
  const fileChange =
    opts?.edit?.after.monthlyBreakdown === fileBreakdown &&
    Object.keys(monthlyBreakdown).length === Object.keys(fileBreakdown).length
      ? changedFileSuppliers(opts.edit.before, opts.edit.after)
      : null;
  let suppliersChanged = fileChange && new Set(fileChange);

  for (const [year, yearBreakdown] of byYear) {
    const yearSupplierMatches =
      aggregateSupplierMatchesFromBreakdown(yearBreakdown);

    const result = await upsertBkmvYearData(
      franchiseeId,
      year,
      yearBreakdown,
      yearSupplierMatches,
      sourceFileId,
      opts
    );

    if (result.skipped) {
      skipped.push(year);
    } else {
      updated.push(year);
      if (result.merged) {
        merged.push(year);
      }
    }
    monthsChanged.push(...result.changedMonths);
    if (!result.changedSuppliers) suppliersChanged = null;
    for (const id of result.changedSuppliers ?? []) suppliersChanged?.add(id);
  }

  // A franchisee's BKMV data just changed — any active reconciliation session
  // that includes this franchisee and overlaps the CHANGED months now has a
  // stale franchisee-side amount. מבנה אחיד files are cumulative from January,
  // so flagging by the file's whole span would re-flag every closed period of
  // the year on each quarterly upload — hence changed months only.
  //
  // skipStaleMarking is for bulk backfills that replay SEVERAL overlapping
  // files for the same franchisee: each replay is diffed against the state the
  // previous one left, so months flip back and forth and every flip reads as a
  // change even when the end state is identical. Such callers own the flagging
  // and should compare the year data once, before and after the whole run.
  const months = [
    ...new Set(monthsChanged.filter((k) => /^\d{4}-\d{2}$/.test(k))),
  ].sort();
  if (!opts?.skipStaleMarking) {
    await flagSessionsStaleForMonths(
      franchiseeId,
      months,
      suppliersChanged ? [...suppliersChanged] : undefined
    );
  }

  return { updated, skipped, merged, changedMonths: months, ownedByNewer };
}

/**
 * Get all BKMV year records for a franchisee
 */
export async function getBkmvYearsForFranchisee(
  franchiseeId: string
): Promise<FranchiseeBkmvYear[]> {
  return database
    .select()
    .from(franchiseeBkmvYear)
    .where(eq(franchiseeBkmvYear.franchiseeId, franchiseeId))
    .orderBy(franchiseeBkmvYear.year);
}

/**
 * Get a single BKMV year record
 */
export async function getBkmvYearData(
  franchiseeId: string,
  year: number
): Promise<FranchiseeBkmvYear | null> {
  const result = await database
    .select()
    .from(franchiseeBkmvYear)
    .where(
      and(
        eq(franchiseeBkmvYear.franchiseeId, franchiseeId),
        eq(franchiseeBkmvYear.year, year)
      )
    )
    .limit(1);

  return result[0] || null;
}

/**
 * Get amount for a supplier from the year table for a specific period.
 * Queries relevant year records and uses getAmountForPeriod logic.
 */
export async function getAmountFromYearTable(
  franchiseeId: string,
  supplierId: string,
  periodStart: string,
  periodEnd: string
): Promise<{ amount: number; fileId: string | null } | null> {
  const startYear = parseInt(periodStart.slice(0, 4), 10);
  const endYear = parseInt(periodEnd.slice(0, 4), 10);

  const yearRecords = await database
    .select()
    .from(franchiseeBkmvYear)
    .where(
      and(
        eq(franchiseeBkmvYear.franchiseeId, franchiseeId),
        gte(franchiseeBkmvYear.year, startYear),
        lte(franchiseeBkmvYear.year, endYear)
      )
    );

  if (yearRecords.length === 0) return null;

  let totalAmount = 0;
  let hasData = false;
  let latestFileId: string | null = null;

  for (const record of yearRecords) {
    const breakdown = record.monthlyBreakdown as MonthlyBreakdown;
    const amount = getAmountForPeriod(breakdown, supplierId, periodStart, periodEnd);
    if (amount !== null) {
      totalAmount += amount;
      hasData = true;
      if (record.latestSourceFileId) {
        latestFileId = record.latestSourceFileId;
      }
    }
  }

  return hasData ? { amount: totalAmount, fileId: latestFileId } : null;
}

type YearAmountRow = Pick<
  FranchiseeBkmvYear,
  "franchiseeId" | "monthlyBreakdown" | "latestSourceFileId"
>;

/** Year rows shared by a batch of session rebuilds, with when each read began. */
export type YearRowsCache = Map<string, { readAt: Date; rows: YearAmountRow[] }>;

/** Every franchisee's year rows for the years a period touches. */
export async function getYearRowsForPeriod(
  periodStart: string,
  periodEnd: string,
  cache?: YearRowsCache
): Promise<{ readAt: Date; rows: YearAmountRow[] }> {
  const startYear = parseInt(periodStart.slice(0, 4), 10);
  const endYear = parseInt(periodEnd.slice(0, 4), 10);
  const key = `${startYear}-${endYear}`;
  const cached = cache?.get(key);
  if (cached) return cached;

  const readAt = new Date();
  const rows = await database
    .select({
      franchiseeId: franchiseeBkmvYear.franchiseeId,
      monthlyBreakdown: franchiseeBkmvYear.monthlyBreakdown,
      latestSourceFileId: franchiseeBkmvYear.latestSourceFileId,
    })
    .from(franchiseeBkmvYear)
    .where(
      and(
        gte(franchiseeBkmvYear.year, startYear),
        lte(franchiseeBkmvYear.year, endYear)
      )
    );
  const entry = { readAt, rows };
  cache?.set(key, entry);
  return entry;
}

/**
 * Bulk query: get all franchisee amounts for a supplier in a period.
 * Returns Map<franchiseeId, { amount, fileId }>.
 */
export async function getAllFranchiseeAmountsFromYearTable(
  supplierId: string,
  periodStart: string,
  periodEnd: string,
  cache?: YearRowsCache
): Promise<Map<string, { amount: number; fileId: string | null }>> {
  const { rows: yearRecords } = await getYearRowsForPeriod(periodStart, periodEnd, cache);

  const result = new Map<string, { amount: number; fileId: string | null }>();

  for (const record of yearRecords) {
    const breakdown = record.monthlyBreakdown as MonthlyBreakdown;
    const amount = getAmountForPeriod(
      breakdown,
      supplierId,
      periodStart,
      periodEnd
    );

    if (amount !== null) {
      const existing = result.get(record.franchiseeId);
      if (existing) {
        existing.amount += amount;
        if (record.latestSourceFileId) {
          existing.fileId = record.latestSourceFileId;
        }
      } else {
        result.set(record.franchiseeId, {
          amount,
          fileId: record.latestSourceFileId,
        });
      }
    }
  }

  return result;
}

/**
 * Credits from a bank or card counted as purchases from this supplier in the
 * period, by franchisee id. Franchisees without any are left out.
 */
export async function getBankCreditsFromYearTable(
  franchiseeIds: string[],
  supplierId: string,
  periodStart: string,
  periodEnd: string
): Promise<Map<string, BankCredit[]>> {
  const result = new Map<string, BankCredit[]>();
  if (franchiseeIds.length === 0) return result;

  const records = await database
    .select({
      franchiseeId: franchiseeBkmvYear.franchiseeId,
      monthlyBreakdown: franchiseeBkmvYear.monthlyBreakdown,
    })
    .from(franchiseeBkmvYear)
    .where(
      and(
        inArray(franchiseeBkmvYear.franchiseeId, franchiseeIds),
        gte(franchiseeBkmvYear.year, parseInt(periodStart.slice(0, 4), 10)),
        lte(franchiseeBkmvYear.year, parseInt(periodEnd.slice(0, 4), 10))
      )
    )
    .orderBy(franchiseeBkmvYear.year);

  for (const record of records) {
    const credits = getBankCreditsForPeriod(
      record.monthlyBreakdown as MonthlyBreakdown,
      supplierId,
      periodStart,
      periodEnd
    );
    if (credits.length === 0) continue;
    result.set(record.franchiseeId, [...(result.get(record.franchiseeId) ?? []), ...credits]);
  }
  return result;
}

/**
 * Lock or unlock a year record (set isComplete)
 */
export async function setYearComplete(
  franchiseeId: string,
  year: number,
  isComplete: boolean
): Promise<FranchiseeBkmvYear | null> {
  const [updated] = await database
    .update(franchiseeBkmvYear)
    .set({ isComplete, updatedAt: new Date() })
    .where(
      and(
        eq(franchiseeBkmvYear.franchiseeId, franchiseeId),
        eq(franchiseeBkmvYear.year, year)
      )
    )
    .returning();

  return updated || null;
}
