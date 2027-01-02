import { database } from "@/db";
import {
  crossReference,
  commission,
  supplier,
  franchisee,
  settlementPeriod,
  user,
  type CrossReference,
  type CreateCrossReferenceData,
  type UpdateCrossReferenceData,
  type Supplier,
} from "@/db/schema";
import { eq, desc, and, sql, inArray } from "drizzle-orm";
import type { AuditContext } from "./auditLog";
import type { BkmvParseResult, SupplierPurchaseSummary } from "@/lib/bkmvdata-parser";
import { matchBkmvSuppliers, type BkmvSupplierMatchingResult } from "@/lib/supplier-matcher";
import { roundPercent } from "@/lib/file-processor";

// ============================================================================
// CROSS-REFERENCE TYPES
// ============================================================================

/**
 * Match status for cross-reference comparisons
 */
export type CrossReferenceMatchStatus = "matched" | "discrepancy" | "pending";

/**
 * Metadata structure for cross-reference comparisons
 */
export type CrossReferenceComparisonMetadata = {
  supplierAmount?: string;
  franchiseeAmount?: string;
  difference?: string;
  differencePercentage?: number;
  matchStatus?: CrossReferenceMatchStatus;
  threshold?: number;
  comparisonDate?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
  commissionIds?: string[];
  adjustmentIds?: string[];
  autoMatched?: boolean;
  manualReview?: boolean;
  supplierName?: string;
  franchiseeName?: string;
  periodStartDate?: string;
  periodEndDate?: string;
  // Resolution fields for discrepancy handling
  resolutionType?: string;
  resolutionAmount?: string;
  resolutionExplanation?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  fileRequestId?: string;
};

/**
 * Extended cross-reference type with related data
 */
export type CrossReferenceWithDetails = CrossReference & {
  supplierInfo?: {
    id: string;
    name: string;
    code: string;
  } | null;
  franchiseeInfo?: {
    id: string;
    name: string;
    code: string;
  } | null;
  createdByUser?: { name: string; email: string } | null;
  comparisonMetadata?: CrossReferenceComparisonMetadata;
};

/**
 * Comparison result for supplier vs franchisee amounts
 */
export type AmountComparisonResult = {
  supplierAmount: number;
  franchiseeAmount: number;
  difference: number;
  absoluteDifference: number;
  differencePercentage: number;
  matchStatus: CrossReferenceMatchStatus;
  threshold: number;
};

/**
 * Reconciliation report entry
 */
export type ReconciliationEntry = {
  supplierId: string;
  supplierName: string;
  franchiseeId: string;
  franchiseeName: string;
  periodStartDate: string;
  periodEndDate: string;
  supplierReportedAmount: number;
  franchiseeReportedAmount: number;
  difference: number;
  matchStatus: CrossReferenceMatchStatus;
  crossReferenceId?: string;
  commissionId?: string;
};

/**
 * Reconciliation report summary
 */
export type ReconciliationReport = {
  periodId?: string;
  periodStartDate: string;
  periodEndDate: string;
  totalPairs: number;
  matchedCount: number;
  discrepancyCount: number;
  pendingCount: number;
  totalSupplierAmount: number;
  totalFranchiseeAmount: number;
  totalDifference: number;
  entries: ReconciliationEntry[];
  generatedAt: string;
};

// ============================================================================
// DEFAULT MATCHING THRESHOLD
// ============================================================================

/**
 * Default threshold for matching amounts (₪10)
 */
export const DEFAULT_MATCH_THRESHOLD = 10;

// ============================================================================
// CORE CROSS-REFERENCE FUNCTIONS
// ============================================================================

/**
 * Get all cross-references
 */
export async function getCrossReferences(): Promise<CrossReference[]> {
  return database
    .select()
    .from(crossReference)
    .orderBy(desc(crossReference.createdAt)) as unknown as Promise<CrossReference[]>;
}

/**
 * Get a single cross-reference by ID
 */
export async function getCrossReferenceById(
  id: string
): Promise<CrossReference | null> {
  const results = (await database
    .select()
    .from(crossReference)
    .where(eq(crossReference.id, id))
    .limit(1)) as unknown as CrossReference[];
  return results[0] || null;
}

/**
 * Get cross-references by source entity
 */
export async function getCrossReferencesBySource(
  sourceType: string,
  sourceId: string
): Promise<CrossReference[]> {
  return database
    .select()
    .from(crossReference)
    .where(
      and(
        eq(crossReference.sourceType, sourceType),
        eq(crossReference.sourceId, sourceId)
      )
    )
    .orderBy(desc(crossReference.createdAt)) as unknown as Promise<CrossReference[]>;
}

/**
 * Get cross-references by target entity
 */
export async function getCrossReferencesByTarget(
  targetType: string,
  targetId: string
): Promise<CrossReference[]> {
  return database
    .select()
    .from(crossReference)
    .where(
      and(
        eq(crossReference.targetType, targetType),
        eq(crossReference.targetId, targetId)
      )
    )
    .orderBy(desc(crossReference.createdAt)) as unknown as Promise<CrossReference[]>;
}

/**
 * Get cross-references by reference type
 */
export async function getCrossReferencesByType(
  referenceType: string
): Promise<CrossReference[]> {
  return database
    .select()
    .from(crossReference)
    .where(eq(crossReference.referenceType, referenceType))
    .orderBy(desc(crossReference.createdAt)) as unknown as Promise<CrossReference[]>;
}

/**
 * Create a new cross-reference
 */
export async function createCrossReference(
  data: CreateCrossReferenceData
): Promise<CrossReference> {
  const [newCrossRef] = (await database
    .insert(crossReference)
    .values(data)
    .returning()) as unknown as CrossReference[];
  return newCrossRef;
}

/**
 * Update an existing cross-reference
 */
export async function updateCrossReference(
  id: string,
  data: UpdateCrossReferenceData
): Promise<CrossReference | null> {
  const results = (await database
    .update(crossReference)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(eq(crossReference.id, id))
    .returning()) as unknown as CrossReference[];
  return results[0] || null;
}

/**
 * Delete a cross-reference
 */
export async function deleteCrossReference(id: string): Promise<boolean> {
  const result = await database
    .delete(crossReference)
    .where(eq(crossReference.id, id));
  return (result.rowCount ?? 0) > 0;
}

// ============================================================================
// AMOUNT COMPARISON FUNCTIONS
// ============================================================================

/**
 * Compare supplier vs franchisee amounts and determine match status
 * Uses threshold of ₪10 by default
 */
export function compareAmounts(
  supplierAmount: number,
  franchiseeAmount: number,
  threshold: number = DEFAULT_MATCH_THRESHOLD
): AmountComparisonResult {
  const difference = supplierAmount - franchiseeAmount;
  const absoluteDifference = Math.abs(difference);

  // Calculate percentage difference (avoid division by zero)
  const baseAmount = Math.max(supplierAmount, franchiseeAmount, 1);
  const differencePercentage = (absoluteDifference / baseAmount) * 100;

  // Determine match status based on threshold
  const matchStatus: CrossReferenceMatchStatus =
    absoluteDifference <= threshold ? "matched" : "discrepancy";

  return {
    supplierAmount,
    franchiseeAmount,
    difference,
    absoluteDifference,
    differencePercentage: roundPercent(differencePercentage),
    matchStatus,
    threshold,
  };
}

/** The row of one supplier-franchisee comparison, before it is saved. */
function buildComparisonCrossReference({
  supplierId,
  franchiseeId,
  supplierAmount,
  franchiseeAmount,
  periodStartDate,
  periodEndDate,
  threshold,
  commissionId,
  createdBy,
  supplierName,
  franchiseeName,
}: {
  supplierId: string;
  franchiseeId: string;
  supplierAmount: number;
  franchiseeAmount: number;
  periodStartDate: string;
  periodEndDate: string;
  threshold: number;
  commissionId?: string;
  createdBy?: string;
  supplierName?: string;
  franchiseeName?: string;
}): CreateCrossReferenceData {
  const comparison = compareAmounts(supplierAmount, franchiseeAmount, threshold);

  const metadata: CrossReferenceComparisonMetadata = {
    supplierAmount: supplierAmount.toFixed(2),
    franchiseeAmount: franchiseeAmount.toFixed(2),
    difference: comparison.difference.toFixed(2),
    differencePercentage: comparison.differencePercentage,
    matchStatus: comparison.matchStatus,
    threshold,
    comparisonDate: new Date().toISOString(),
    autoMatched: comparison.matchStatus === "matched",
    manualReview: comparison.matchStatus === "discrepancy",
    supplierName,
    franchiseeName,
    periodStartDate,
    periodEndDate,
    commissionIds: commissionId ? [commissionId] : [],
  };

  return {
    id: crypto.randomUUID(),
    sourceType: "supplier",
    sourceId: supplierId,
    targetType: "franchisee",
    targetId: franchiseeId,
    referenceType: "amount_comparison",
    referenceCode: `${supplierId}-${franchiseeId}-${periodStartDate}`,
    description: `Amount comparison for period ${periodStartDate} to ${periodEndDate}`,
    metadata,
    isActive: true,
    createdBy: createdBy || null,
  };
}

/**
 * Create a cross-reference for a supplier-franchisee comparison
 */
export async function createComparisonCrossReference(
  supplierId: string,
  franchiseeId: string,
  supplierAmount: number,
  franchiseeAmount: number,
  periodStartDate: string,
  periodEndDate: string,
  threshold: number = DEFAULT_MATCH_THRESHOLD,
  commissionId?: string,
  createdBy?: string,
  supplierName?: string,
  franchiseeName?: string
): Promise<CrossReference> {
  // Use provided names or fetch from DB
  let resolvedSupplierName = supplierName;
  let resolvedFranchiseeName = franchiseeName;

  if (!resolvedSupplierName) {
    const [supplierData] = await database
      .select({ name: supplier.name })
      .from(supplier)
      .where(eq(supplier.id, supplierId))
      .limit(1);
    resolvedSupplierName = supplierData?.name;
  }

  if (!resolvedFranchiseeName) {
    const [franchiseeData] = await database
      .select({ name: franchisee.name })
      .from(franchisee)
      .where(eq(franchisee.id, franchiseeId))
      .limit(1);
    resolvedFranchiseeName = franchiseeData?.name;
  }

  return createCrossReference(
    buildComparisonCrossReference({
      supplierId,
      franchiseeId,
      supplierAmount,
      franchiseeAmount,
      periodStartDate,
      periodEndDate,
      threshold,
      commissionId,
      createdBy,
      supplierName: resolvedSupplierName,
      franchiseeName: resolvedFranchiseeName,
    })
  );
}

/**
 * Update match status for a cross-reference (for manual review)
 */
export async function updateMatchStatus(
  crossRefId: string,
  newStatus: CrossReferenceMatchStatus,
  reviewedBy: string,
  reviewNotes?: string
): Promise<CrossReference | null> {
  const existing = await getCrossReferenceById(crossRefId);
  if (!existing) return null;

  const currentMetadata = (existing.metadata as CrossReferenceComparisonMetadata) || {};

  const updatedMetadata: CrossReferenceComparisonMetadata = {
    ...currentMetadata,
    matchStatus: newStatus,
    reviewedBy,
    reviewedAt: new Date().toISOString(),
    reviewNotes: reviewNotes || currentMetadata.reviewNotes,
    manualReview: false, // No longer needs review
  };

  return updateCrossReference(crossRefId, {
    metadata: updatedMetadata,
  });
}

// ============================================================================
// RECONCILIATION REPORT FUNCTIONS
// ============================================================================

/**
 * Get all cross-references with comparison metadata for a period
 */
export async function getComparisonsByPeriod(
  periodStartDate: string,
  periodEndDate: string
): Promise<CrossReferenceWithDetails[]> {
  const results = await database
    .select({
      crossRef: crossReference,
      supplierName: supplier.name,
      supplierCode: supplier.code,
      franchiseeName: franchisee.name,
      franchiseeCode: franchisee.code,
      createdByName: user.name,
      createdByEmail: user.email,
    })
    .from(crossReference)
    .leftJoin(supplier, eq(crossReference.sourceId, supplier.id))
    .leftJoin(franchisee, eq(crossReference.targetId, franchisee.id))
    .leftJoin(user, eq(crossReference.createdBy, user.id))
    .where(
      and(
        eq(crossReference.referenceType, "amount_comparison"),
        eq(crossReference.isActive, true),
        sql`${crossReference.metadata}->>'periodStartDate' = ${periodStartDate}`,
        sql`${crossReference.metadata}->>'periodEndDate' = ${periodEndDate}`
      )
    )
    .orderBy(desc(crossReference.createdAt));

  return results
    .map((row) => ({
      ...row.crossRef,
      supplierInfo: row.supplierName
        ? {
            id: row.crossRef.sourceId,
            name: row.supplierName,
            code: row.supplierCode!,
          }
        : null,
      franchiseeInfo: row.franchiseeName
        ? {
            id: row.crossRef.targetId,
            name: row.franchiseeName,
            code: row.franchiseeCode!,
          }
        : null,
      createdByUser: row.createdByName
        ? { name: row.createdByName, email: row.createdByEmail! }
        : null,
      comparisonMetadata: row.crossRef.metadata as CrossReferenceComparisonMetadata,
    }));
}

/**
 * Get discrepancies (cross-references that need review)
 */
export async function getDiscrepancies(): Promise<CrossReferenceWithDetails[]> {
  const results = await database
    .select({
      crossRef: crossReference,
      supplierName: supplier.name,
      supplierCode: supplier.code,
      franchiseeName: franchisee.name,
      franchiseeCode: franchisee.code,
      createdByName: user.name,
      createdByEmail: user.email,
    })
    .from(crossReference)
    .leftJoin(supplier, eq(crossReference.sourceId, supplier.id))
    .leftJoin(franchisee, eq(crossReference.targetId, franchisee.id))
    .leftJoin(user, eq(crossReference.createdBy, user.id))
    .where(
      and(
        eq(crossReference.referenceType, "amount_comparison"),
        eq(crossReference.isActive, true),
        sql`${crossReference.metadata}->>'matchStatus' = 'discrepancy'`,
        sql`(${crossReference.metadata}->>'manualReview')::boolean IS DISTINCT FROM false`
      )
    )
    .orderBy(desc(crossReference.createdAt));

  return results
    .map((row) => ({
      ...row.crossRef,
      supplierInfo: row.supplierName
        ? {
            id: row.crossRef.sourceId,
            name: row.supplierName,
            code: row.supplierCode!,
          }
        : null,
      franchiseeInfo: row.franchiseeName
        ? {
            id: row.crossRef.targetId,
            name: row.franchiseeName,
            code: row.franchiseeCode!,
          }
        : null,
      createdByUser: row.createdByName
        ? { name: row.createdByName, email: row.createdByEmail! }
        : null,
      comparisonMetadata: row.crossRef.metadata as CrossReferenceComparisonMetadata,
    }));
}

/**
 * Generate a reconciliation report for a period
 */
export async function generateReconciliationReport(
  periodStartDate: string,
  periodEndDate: string,
  supplierId?: string,
  franchiseeId?: string
): Promise<ReconciliationReport> {
  const comparisons = await getComparisonsByPeriod(periodStartDate, periodEndDate);

  // Filter by supplier/franchisee if specified
  let filteredComparisons = comparisons;
  if (supplierId) {
    filteredComparisons = filteredComparisons.filter(
      (c) => c.sourceId === supplierId
    );
  }
  if (franchiseeId) {
    filteredComparisons = filteredComparisons.filter(
      (c) => c.targetId === franchiseeId
    );
  }

  // Build report entries
  const entries: ReconciliationEntry[] = filteredComparisons.map((c) => {
    const metadata = c.comparisonMetadata || {};
    return {
      supplierId: c.sourceId,
      supplierName: c.supplierInfo?.name || metadata.supplierName || "Unknown",
      franchiseeId: c.targetId,
      franchiseeName: c.franchiseeInfo?.name || metadata.franchiseeName || "Unknown",
      periodStartDate: metadata.periodStartDate || periodStartDate,
      periodEndDate: metadata.periodEndDate || periodEndDate,
      supplierReportedAmount: parseFloat(metadata.supplierAmount || "0"),
      franchiseeReportedAmount: parseFloat(metadata.franchiseeAmount || "0"),
      difference: parseFloat(metadata.difference || "0"),
      matchStatus: metadata.matchStatus || "pending",
      crossReferenceId: c.id,
      commissionId: metadata.commissionIds?.[0],
    };
  });

  // Calculate totals
  const matchedCount = entries.filter((e) => e.matchStatus === "matched").length;
  const discrepancyCount = entries.filter((e) => e.matchStatus === "discrepancy").length;
  const pendingCount = entries.filter((e) => e.matchStatus === "pending").length;

  const totalSupplierAmount = entries.reduce(
    (sum, e) => sum + e.supplierReportedAmount,
    0
  );
  const totalFranchiseeAmount = entries.reduce(
    (sum, e) => sum + e.franchiseeReportedAmount,
    0
  );
  const totalDifference = entries.reduce(
    (sum, e) => sum + Math.abs(e.difference),
    0
  );

  return {
    periodStartDate,
    periodEndDate,
    totalPairs: entries.length,
    matchedCount,
    discrepancyCount,
    pendingCount,
    totalSupplierAmount: Math.round(totalSupplierAmount),
    totalFranchiseeAmount: Math.round(totalFranchiseeAmount),
    totalDifference: Math.round(totalDifference),
    entries,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Get reconciliation statistics
 */
export async function getReconciliationStats(): Promise<{
  total: number;
  matched: number;
  discrepancies: number;
  pending: number;
  bySupplier: Record<string, { matched: number; discrepancy: number }>;
}> {
  const rows = await database
    .select({
      sourceId: crossReference.sourceId,
      matchStatus: sql<string>`coalesce(${crossReference.metadata}->>'matchStatus', 'pending')`,
      count: sql<number>`count(*)::int`,
    })
    .from(crossReference)
    .where(eq(crossReference.referenceType, "amount_comparison"))
    .groupBy(crossReference.sourceId, sql`${crossReference.metadata}->>'matchStatus'`);

  const stats = {
    total: 0,
    matched: 0,
    discrepancies: 0,
    pending: 0,
    bySupplier: {} as Record<string, { matched: number; discrepancy: number }>,
  };

  for (const row of rows) {
    stats.total += row.count;
    const status = row.matchStatus || "pending";

    if (status === "matched") {
      stats.matched += row.count;
    } else if (status === "discrepancy") {
      stats.discrepancies += row.count;
    } else {
      stats.pending += row.count;
    }

    if (!stats.bySupplier[row.sourceId]) {
      stats.bySupplier[row.sourceId] = { matched: 0, discrepancy: 0 };
    }
    if (status === "matched") {
      stats.bySupplier[row.sourceId].matched += row.count;
    } else if (status === "discrepancy") {
      stats.bySupplier[row.sourceId].discrepancy += row.count;
    }
  }

  return stats;
}

/** Rows per INSERT: 13 parameters each, far below Postgres' limit of 65,535. */
const COMPARISON_INSERT_BATCH = 1000;

/**
 * Insert comparison rows in one statement. If the database rejects the
 * statement (data or constraint error, deadlock) nothing of it was saved, so
 * the rows go in one by one: those before the bad row are kept and its error
 * is thrown. Any other error, such as a lost connection, is thrown as is: the
 * statement may have been saved, and the next run skips what is there.
 */
async function insertComparisonRows(
  rows: CreateCrossReferenceData[]
): Promise<CrossReference[]> {
  try {
    return (await database
      .insert(crossReference)
      .values(rows)
      .returning()) as unknown as CrossReference[];
  } catch (error) {
    // Not getDatabaseError: it drops codes with letters, such as deadlock 40P01.
    const code = (error as { cause?: { code?: string } }).cause?.code;
    if (!/^(22|23|40)/.test(code ?? "")) throw error;

    const saved: CrossReference[] = [];
    for (const row of rows) saved.push(await createCrossReference(row));
    return saved;
  }
}

/**
 * Perform bulk comparison for commissions in a period
 * This compares all commission records for a given period and creates cross-references
 */
export async function performBulkComparison(
  periodStartDate: string,
  periodEndDate: string,
  threshold: number = DEFAULT_MATCH_THRESHOLD,
  createdBy?: string
): Promise<{
  created: number;
  matched: number;
  discrepancies: number;
  crossReferences: CrossReference[];
}> {
  // Get all commissions for the period
  const commissions = await database
    .select({
      id: commission.id,
      supplierId: commission.supplierId,
      franchiseeId: commission.franchiseeId,
      grossAmount: commission.grossAmount,
      supplierName: supplier.name,
      franchiseeName: franchisee.name,
    })
    .from(commission)
    .leftJoin(supplier, eq(commission.supplierId, supplier.id))
    .leftJoin(franchisee, eq(commission.franchiseeId, franchisee.id))
    .where(
      and(
        eq(commission.periodStartDate, periodStartDate),
        eq(commission.periodEndDate, periodEndDate)
      )
    );

  const results = {
    created: 0,
    matched: 0,
    discrepancies: 0,
    crossReferences: [] as CrossReference[],
  };

  // Batch fetch ALL existing cross-references for the involved suppliers
  const supplierIds = [...new Set(commissions.map((c) => c.supplierId))];
  const existingRefs = supplierIds.length > 0
    ? await database
        .select()
        .from(crossReference)
        .where(
          and(
            eq(crossReference.sourceType, "supplier"),
            inArray(crossReference.sourceId, supplierIds),
            eq(crossReference.targetType, "franchisee"),
            eq(crossReference.referenceType, "amount_comparison")
          )
        )
    : [];

  // Build a Set for O(1) lookup: "supplierId-franchiseeId" for matching period
  const existingSet = new Set<string>();
  for (const ref of existingRefs) {
    const metadata = ref.metadata as CrossReferenceComparisonMetadata;
    if (
      metadata?.periodStartDate === periodStartDate &&
      metadata?.periodEndDate === periodEndDate
    ) {
      existingSet.add(`${ref.sourceId}-${ref.targetId}`);
    }
  }

  // The screen lists the newest row first, so every row keeps its own time.
  const startedAt = Date.now();
  const newRows = commissions
    .filter((c) => !existingSet.has(`${c.supplierId}-${c.franchiseeId}`))
    .map((c, index) => {
      const createdAt = new Date(startedAt + index);
      return {
        ...buildComparisonCrossReference({
          supplierId: c.supplierId,
          franchiseeId: c.franchiseeId,
          supplierAmount: parseFloat(c.grossAmount || "0"),
          franchiseeAmount: 0,
          periodStartDate,
          periodEndDate,
          threshold,
          commissionId: c.id,
          createdBy,
          supplierName: c.supplierName ?? undefined,
          franchiseeName: c.franchiseeName ?? undefined,
        }),
        createdAt,
        updatedAt: createdAt,
      };
    });

  for (let i = 0; i < newRows.length; i += COMPARISON_INSERT_BATCH) {
    const saved = await insertComparisonRows(newRows.slice(i, i + COMPARISON_INSERT_BATCH));
    for (const crossRef of saved) {
      const metadata = crossRef.metadata as CrossReferenceComparisonMetadata;
      if (metadata?.matchStatus === "matched") {
        results.matched++;
      } else {
        results.discrepancies++;
      }
      results.created++;
      results.crossReferences.push(crossRef);
    }
  }

  return results;
}

/**
 * Update franchisee reported amount for a cross-reference
 */
export async function updateFranchiseeAmount(
  crossRefId: string,
  franchiseeAmount: number,
  threshold: number = DEFAULT_MATCH_THRESHOLD
): Promise<CrossReference | null> {
  const existing = await getCrossReferenceById(crossRefId);
  if (!existing) return null;

  const currentMetadata = (existing.metadata as CrossReferenceComparisonMetadata) || {};
  const supplierAmount = parseFloat(currentMetadata.supplierAmount || "0");

  // Recalculate comparison
  const comparison = compareAmounts(supplierAmount, franchiseeAmount, threshold);

  const updatedMetadata: CrossReferenceComparisonMetadata = {
    ...currentMetadata,
    franchiseeAmount: franchiseeAmount.toFixed(2),
    difference: comparison.difference.toFixed(2),
    differencePercentage: comparison.differencePercentage,
    matchStatus: comparison.matchStatus,
    threshold,
    autoMatched: comparison.matchStatus === "matched",
    manualReview: comparison.matchStatus === "discrepancy",
    comparisonDate: new Date().toISOString(),
  };

  return updateCrossReference(crossRefId, {
    metadata: updatedMetadata,
  });
}

// ============================================================================
// BKMVDATA PROCESSING FUNCTIONS
// ============================================================================

/**
 * Result of processing BKMVDATA for a franchisee
 */
export interface BkmvDataProcessingResult {
  franchiseeId: string;
  franchiseeName: string;
  periodStartDate: string;
  periodEndDate: string;
  suppliersProcessed: number;
  suppliersMatched: number;
  suppliersUnmatched: number;
  crossReferencesUpdated: number;
  crossReferencesCreated: number;
  matchedSuppliers: Array<{
    bkmvName: string;
    supplierId: string;
    supplierName: string;
    amount: number;
    confidence: number;
    crossRefId: string;
    matchStatus: CrossReferenceMatchStatus;
  }>;
  unmatchedSuppliers: Array<{
    bkmvName: string;
    amount: number;
    transactionCount: number;
  }>;
  errors: string[];
}

/**
 * Find or create cross-reference for a supplier-franchisee pair in a period
 */
async function findOrCreateCrossReference(
  supplierId: string,
  franchiseeId: string,
  periodStartDate: string,
  periodEndDate: string,
  createdBy?: string
): Promise<CrossReference> {
  // Look for existing cross-reference
  const existingRefs = await database
    .select()
    .from(crossReference)
    .where(
      and(
        eq(crossReference.sourceType, "supplier"),
        eq(crossReference.sourceId, supplierId),
        eq(crossReference.targetType, "franchisee"),
        eq(crossReference.targetId, franchiseeId),
        eq(crossReference.referenceType, "amount_comparison")
      )
    );

  // Check if one exists for this period
  const existingForPeriod = existingRefs.find((ref) => {
    const metadata = ref.metadata as CrossReferenceComparisonMetadata;
    return (
      metadata?.periodStartDate === periodStartDate &&
      metadata?.periodEndDate === periodEndDate
    );
  });

  if (existingForPeriod) {
    return existingForPeriod;
  }

  // Create new cross-reference with franchisee amount = 0
  // This will be updated when we have both amounts
  return createComparisonCrossReference(
    supplierId,
    franchiseeId,
    0, // Supplier amount - to be filled when supplier report arrives
    0, // Franchisee amount - to be filled now
    periodStartDate,
    periodEndDate,
    DEFAULT_MATCH_THRESHOLD,
    undefined,
    createdBy
  );
}

/**
 * Process BKMVDATA file for a franchisee and update cross-references
 *
 * @param franchiseeId - The franchisee ID
 * @param bkmvData - Parsed BKMVDATA result
 * @param periodStartDate - Start date of the period (YYYY-MM-DD)
 * @param periodEndDate - End date of the period (YYYY-MM-DD)
 * @param createdBy - User who initiated the processing
 * @param options - Optional pre-fetched data to avoid redundant queries
 * @returns Processing result with statistics
 */
export async function processFranchiseeBkmvData(
  franchiseeId: string,
  bkmvData: BkmvParseResult,
  periodStartDate: string,
  periodEndDate: string,
  createdBy?: string,
  options?: {
    franchiseeName?: string;
    matchResults?: BkmvSupplierMatchingResult[];
  }
): Promise<BkmvDataProcessingResult> {
  // Use provided franchisee name or fetch from DB
  let resolvedFranchiseeName = options?.franchiseeName;
  if (!resolvedFranchiseeName) {
    const [franchiseeData] = await database
      .select({ name: franchisee.name })
      .from(franchisee)
      .where(eq(franchisee.id, franchiseeId))
      .limit(1);

    if (!franchiseeData) {
      throw new Error(`Franchisee not found: ${franchiseeId}`);
    }
    resolvedFranchiseeName = franchiseeData.name;
  }

  // Use provided match results or compute from scratch
  let matchingResults = options?.matchResults;
  if (!matchingResults) {
    const suppliers = await database
      .select()
      .from(supplier)
      .where(eq(supplier.isActive, true)) as unknown as Supplier[];

    matchingResults = matchBkmvSuppliers(
      bkmvData.supplierSummary,
      suppliers,
      { minConfidence: 0.6, reviewThreshold: 1.0 }
    );
  }

  const result: BkmvDataProcessingResult = {
    franchiseeId,
    franchiseeName: resolvedFranchiseeName,
    periodStartDate,
    periodEndDate,
    suppliersProcessed: matchingResults.length,
    suppliersMatched: 0,
    suppliersUnmatched: 0,
    crossReferencesUpdated: 0,
    crossReferencesCreated: 0,
    matchedSuppliers: [],
    unmatchedSuppliers: [],
    errors: [],
  };

  // Separate matched from unmatched
  const matchedEntries: Array<{ match: BkmvSupplierMatchingResult; supplierId: string; supplierName: string }> = [];
  for (const match of matchingResults) {
    if (match.matchResult.matchedSupplier) {
      result.suppliersMatched++;
      matchedEntries.push({
        match,
        supplierId: match.matchResult.matchedSupplier.id,
        supplierName: match.matchResult.matchedSupplier.name,
      });
    } else {
      result.suppliersUnmatched++;
      result.unmatchedSuppliers.push({
        bkmvName: match.bkmvName,
        amount: match.amount,
        transactionCount: match.transactionCount,
      });
    }
  }

  if (matchedEntries.length === 0) {
    return result;
  }

  // Batch fetch ALL existing cross-references for this franchisee + all matched supplier IDs
  const supplierIds = matchedEntries.map(e => e.supplierId);
  const existingCrossRefs = await database
    .select()
    .from(crossReference)
    .where(
      and(
        eq(crossReference.sourceType, "supplier"),
        inArray(crossReference.sourceId, supplierIds),
        eq(crossReference.targetType, "franchisee"),
        eq(crossReference.targetId, franchiseeId),
        eq(crossReference.referenceType, "amount_comparison")
      )
    );

  // Index existing cross-refs by supplier ID + period for O(1) lookup
  const existingBySupplier = new Map<string, CrossReference>();
  for (const ref of existingCrossRefs) {
    const metadata = ref.metadata as CrossReferenceComparisonMetadata;
    if (
      metadata?.periodStartDate === periodStartDate &&
      metadata?.periodEndDate === periodEndDate
    ) {
      existingBySupplier.set(ref.sourceId, ref);
    }
  }

  // Process each matched supplier - create or update cross-references
  const toCreate: Array<{ entry: typeof matchedEntries[number]; }> = [];
  const toUpdate: Array<{ entry: typeof matchedEntries[number]; existingRef: CrossReference }> = [];

  for (const entry of matchedEntries) {
    const existing = existingBySupplier.get(entry.supplierId);
    if (existing) {
      toUpdate.push({ entry, existingRef: existing });
    } else {
      toCreate.push({ entry });
    }
  }

  // Batch create new cross-references
  for (const { entry } of toCreate) {
    try {
      const newRef = await createComparisonCrossReference(
        entry.supplierId,
        franchiseeId,
        0, // Supplier amount - to be filled when supplier report arrives
        0, // Franchisee amount - will be updated immediately below
        periodStartDate,
        periodEndDate,
        DEFAULT_MATCH_THRESHOLD,
        undefined,
        createdBy,
        entry.supplierName,
        resolvedFranchiseeName
      );

      // Now update with the franchisee amount
      const comparison = compareAmounts(0, entry.match.amount);
      const updatedMetadata: CrossReferenceComparisonMetadata = {
        ...(newRef.metadata as CrossReferenceComparisonMetadata),
        franchiseeAmount: entry.match.amount.toFixed(2),
        difference: comparison.difference.toFixed(2),
        differencePercentage: comparison.differencePercentage,
        matchStatus: "pending",
        threshold: comparison.threshold,
        autoMatched: false,
        manualReview: false,
        comparisonDate: new Date().toISOString(),
        franchiseeName: resolvedFranchiseeName,
        supplierName: entry.supplierName,
      };

      await updateCrossReference(newRef.id, { metadata: updatedMetadata });

      result.crossReferencesCreated++;
      result.matchedSuppliers.push({
        bkmvName: entry.match.bkmvName,
        supplierId: entry.supplierId,
        supplierName: entry.supplierName,
        amount: entry.match.amount,
        confidence: entry.match.matchResult.confidence,
        crossRefId: newRef.id,
        matchStatus: "pending",
      });
    } catch (error) {
      result.errors.push(`Error creating cross-ref for ${entry.match.bkmvName}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  // Batch update existing cross-references
  for (const { entry, existingRef } of toUpdate) {
    try {
      const metadata = existingRef.metadata as CrossReferenceComparisonMetadata;
      const supplierAmount = parseFloat(metadata?.supplierAmount || "0");
      const comparison = compareAmounts(supplierAmount, entry.match.amount);

      const updatedMetadata: CrossReferenceComparisonMetadata = {
        ...metadata,
        franchiseeAmount: entry.match.amount.toFixed(2),
        difference: comparison.difference.toFixed(2),
        differencePercentage: comparison.differencePercentage,
        matchStatus: supplierAmount > 0 ? comparison.matchStatus : "pending",
        threshold: comparison.threshold,
        autoMatched: supplierAmount > 0 && comparison.matchStatus === "matched",
        manualReview: supplierAmount > 0 && comparison.matchStatus === "discrepancy",
        comparisonDate: new Date().toISOString(),
        franchiseeName: resolvedFranchiseeName,
        supplierName: entry.supplierName,
      };

      await updateCrossReference(existingRef.id, { metadata: updatedMetadata });

      result.crossReferencesUpdated++;
      result.matchedSuppliers.push({
        bkmvName: entry.match.bkmvName,
        supplierId: entry.supplierId,
        supplierName: entry.supplierName,
        amount: entry.match.amount,
        confidence: entry.match.matchResult.confidence,
        crossRefId: existingRef.id,
        matchStatus: supplierAmount > 0 ? comparison.matchStatus : "pending",
      });
    } catch (error) {
      result.errors.push(`Error updating cross-ref for ${entry.match.bkmvName}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  return result;
}

/**
 * Get cross-references for a specific franchisee and period
 */
export async function getCrossReferencesByFranchiseeAndPeriod(
  franchiseeId: string,
  periodStartDate: string,
  periodEndDate: string
): Promise<CrossReferenceWithDetails[]> {
  const results = await database
    .select({
      crossRef: crossReference,
      supplierName: supplier.name,
      supplierCode: supplier.code,
      franchiseeName: franchisee.name,
      franchiseeCode: franchisee.code,
      createdByName: user.name,
      createdByEmail: user.email,
    })
    .from(crossReference)
    .leftJoin(supplier, eq(crossReference.sourceId, supplier.id))
    .leftJoin(franchisee, eq(crossReference.targetId, franchisee.id))
    .leftJoin(user, eq(crossReference.createdBy, user.id))
    .where(
      and(
        eq(crossReference.targetType, "franchisee"),
        eq(crossReference.targetId, franchiseeId),
        eq(crossReference.referenceType, "amount_comparison"),
        eq(crossReference.isActive, true)
      )
    )
    .orderBy(desc(crossReference.createdAt));

  // Filter by period dates in metadata
  return results
    .filter((row) => {
      const metadata = row.crossRef.metadata as CrossReferenceComparisonMetadata;
      return (
        metadata?.periodStartDate === periodStartDate &&
        metadata?.periodEndDate === periodEndDate
      );
    })
    .map((row) => ({
      ...row.crossRef,
      supplierInfo: row.supplierName
        ? {
            id: row.crossRef.sourceId,
            name: row.supplierName,
            code: row.supplierCode!,
          }
        : null,
      franchiseeInfo: row.franchiseeName
        ? {
            id: row.crossRef.targetId,
            name: row.franchiseeName,
            code: row.franchiseeCode!,
          }
        : null,
      createdByUser: row.createdByName
        ? { name: row.createdByName, email: row.createdByEmail! }
        : null,
      comparisonMetadata: row.crossRef.metadata as CrossReferenceComparisonMetadata,
    }));
}

/**
 * Get all cross-references for comparison view (admin)
 */
export async function getAllCrossReferencesForComparison(
  periodStartDate?: string,
  periodEndDate?: string
): Promise<CrossReferenceWithDetails[]> {
  const results = await database
    .select({
      crossRef: crossReference,
      supplierName: supplier.name,
      supplierCode: supplier.code,
      franchiseeName: franchisee.name,
      franchiseeCode: franchisee.code,
      createdByName: user.name,
      createdByEmail: user.email,
    })
    .from(crossReference)
    .leftJoin(supplier, eq(crossReference.sourceId, supplier.id))
    .leftJoin(franchisee, eq(crossReference.targetId, franchisee.id))
    .leftJoin(user, eq(crossReference.createdBy, user.id))
    .where(
      and(
        eq(crossReference.referenceType, "amount_comparison"),
        eq(crossReference.isActive, true)
      )
    )
    .orderBy(desc(crossReference.createdAt));

  // Filter by period if provided
  let filteredResults = results;
  if (periodStartDate && periodEndDate) {
    filteredResults = results.filter((row) => {
      const metadata = row.crossRef.metadata as CrossReferenceComparisonMetadata;
      return (
        metadata?.periodStartDate === periodStartDate &&
        metadata?.periodEndDate === periodEndDate
      );
    });
  }

  return filteredResults.map((row) => ({
    ...row.crossRef,
    supplierInfo: row.supplierName
      ? {
          id: row.crossRef.sourceId,
          name: row.supplierName,
          code: row.supplierCode!,
        }
      : null,
    franchiseeInfo: row.franchiseeName
      ? {
          id: row.crossRef.targetId,
          name: row.franchiseeName,
          code: row.franchiseeCode!,
        }
      : null,
    createdByUser: row.createdByName
      ? { name: row.createdByName, email: row.createdByEmail! }
      : null,
    comparisonMetadata: row.crossRef.metadata as CrossReferenceComparisonMetadata,
  }));
}
