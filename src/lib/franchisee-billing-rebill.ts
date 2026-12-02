import {
  calculateCanonicalApproval,
  validateApprovalCalculation,
  type ApprovalCalculationConfig,
  type ApprovalCalculationRow,
  type ApprovalPeriod,
  type CanonicalApprovalCalculation,
} from "@/lib/franchisee-billing-approval";
import type { RoyaltyTier, RoyaltyTierBasis } from "@/lib/royalty";
import {
  franchiseeRoyaltySaveResponseSchema,
  type FranchiseeBillingRebillResult,
  type RebillSkipReason,
} from "@/schemas/franchisee-billing-rebill";

/**
 * Recalculates a franchisee's open (draft) royalty rows after their royalty
 * settings change.
 *
 * A draft is computed once, when the month's Tabit file is processed. Without
 * this, a scale edited afterwards left the month billed at the old rate, and the
 * only way out was re-running the file. Approved and exported rows are never
 * touched — they keep the settings they were approved under.
 *
 * The figures are a pure function of the row's stored inputs (receipts, tips,
 * discount) and the current settings — the same calculation the month lock
 * checks against — so no workbook is re-read and no other franchisee's row is
 * rewritten.
 */

export interface RebillFranchiseeSettings {
  readonly isActive: boolean;
  readonly status: string;
  readonly royaltyTiers: readonly RoyaltyTier[] | null;
  readonly royaltyTiersConfirmed: boolean;
  readonly royaltyTierBasis: RoyaltyTierBasis;
  readonly royaltyIncludeTips: boolean;
  readonly marketingFeeRate: string | null;
}

export interface RebillDraftRow extends ApprovalCalculationRow {
  readonly id: string;
  readonly periodYear: number;
  readonly periodMonth: number;
}

export interface RebillRowUpdate {
  readonly id: string;
  readonly periodYear: number;
  readonly periodMonth: number;
  readonly previousTierRate: string;
  readonly includeTips: boolean;
  readonly values: CanonicalApprovalCalculation;
}

export interface RebillSkip {
  readonly periodYear: number;
  readonly periodMonth: number;
  readonly reason: RebillSkipReason;
}

export interface DraftRebillPlan {
  readonly updates: readonly RebillRowUpdate[];
  readonly skipped: readonly RebillSkip[];
}

export interface RebillStore {
  loadSettings(franchiseeId: string): Promise<RebillFranchiseeSettings | null>;
  /** Draft, not-exported rows of the franchisee, locked for update. */
  loadDraftRowsForUpdate(
    franchiseeId: string,
  ): Promise<readonly RebillDraftRow[]>;
  loadVatRate(period: ApprovalPeriod): Promise<number | null>;
  /** False when the row stopped being a draft before it could be rewritten. */
  updateDraft(update: RebillRowUpdate): Promise<boolean>;
}

export interface RebillOperations {
  withTransaction<T>(work: (store: RebillStore) => Promise<T>): Promise<T>;
}

/** Mirrors the upload's configuration findings: settings that cannot bill. */
function settingsBlockReason(
  settings: RebillFranchiseeSettings,
): RebillSkipReason | null {
  if (!settings.isActive || settings.status !== "active") {
    return "inactive_franchisee";
  }
  if (!settings.royaltyTiers?.length || !settings.royaltyTiersConfirmed) {
    return "unconfirmed_tiers";
  }
  if (settings.marketingFeeRate === null) return "missing_marketing_rate";
  return null;
}

function skipOf(row: RebillDraftRow, reason: RebillSkipReason): RebillSkip {
  return { periodYear: row.periodYear, periodMonth: row.periodMonth, reason };
}

/** The row's update, its skip, or null when it already matches. */
function planRow(
  row: RebillDraftRow,
  settings: RebillFranchiseeSettings,
  vat: number | null,
): RebillRowUpdate | RebillSkip | null {
  if (vat === null) return skipOf(row, "missing_vat_rate");
  const includeTips = settings.royaltyIncludeTips;
  const config: ApprovalCalculationConfig = {
    tiers: settings.royaltyTiers ?? [],
    tierBasis: settings.royaltyTierBasis,
    marketingRate: Number(settings.marketingFeeRate),
    vat,
  };
  const recalculated = { ...row, includeTips };
  const values = calculateCanonicalApproval(recalculated, config);
  if (Number(values.grossBase) < 0) return skipOf(row, "negative_base");
  const unchanged =
    row.includeTips === includeTips &&
    validateApprovalCalculation(recalculated, config).success;
  if (unchanged) return null;
  return {
    id: row.id,
    periodYear: row.periodYear,
    periodMonth: row.periodMonth,
    previousTierRate: row.tierRate,
    includeTips,
    values,
  };
}

export function planDraftRebill(
  settings: RebillFranchiseeSettings,
  rows: readonly RebillDraftRow[],
  vatFor: (periodYear: number, periodMonth: number) => number | null,
): DraftRebillPlan {
  const blocked = settingsBlockReason(settings);
  if (blocked) {
    return { updates: [], skipped: rows.map((row) => skipOf(row, blocked)) };
  }
  const planned = rows.map((row) =>
    planRow(row, settings, vatFor(row.periodYear, row.periodMonth)),
  );
  return {
    updates: planned.filter(
      (entry): entry is RebillRowUpdate => entry !== null && "values" in entry,
    ),
    skipped: planned.filter(
      (entry): entry is RebillSkip => entry !== null && "reason" in entry,
    ),
  };
}

const periodKey = (year: number, month: number) => `${year}-${month}`;

async function loadVatRates(
  store: RebillStore,
  rows: readonly RebillDraftRow[],
): Promise<ReadonlyMap<string, number | null>> {
  const periods = [
    ...new Map(
      rows.map((row) => [
        periodKey(row.periodYear, row.periodMonth),
        { year: row.periodYear, month: row.periodMonth },
      ]),
    ).values(),
  ];
  const rates = await Promise.all(
    periods.map(async (period) => {
      const rate = await store.loadVatRate(period);
      return [periodKey(period.year, period.month), rate] as const;
    }),
  );
  return new Map(rates);
}

/** Rewrites the franchisee's draft rows that no longer match its settings. */
export async function rebillFranchiseeDrafts(
  franchiseeId: string,
  operations: RebillOperations,
): Promise<FranchiseeBillingRebillResult> {
  return operations.withTransaction(async (store) => {
    const settings = await store.loadSettings(franchiseeId);
    if (!settings) return { updated: [], skipped: [] };
    const rows = await store.loadDraftRowsForUpdate(franchiseeId);
    const vatRates = await loadVatRates(store, rows);
    const plan = planDraftRebill(
      settings,
      rows,
      (year, month) => vatRates.get(periodKey(year, month)) ?? null,
    );
    const written: RebillRowUpdate[] = [];
    for (const update of plan.updates) {
      if (await store.updateDraft(update)) written.push(update);
    }
    return {
      updated: written.map((update) => ({
        periodYear: update.periodYear,
        periodMonth: update.periodMonth,
        previousTierRate: update.previousTierRate,
        tierRate: update.values.tierRate,
      })),
      skipped: [...plan.skipped],
    };
  });
}

const SKIP_REASON_LABELS: Readonly<Record<RebillSkipReason, string>> = {
  inactive_franchisee: "הזכיין אינו פעיל",
  unconfirmed_tiers: "המדרגות חסרות או טרם אושרו",
  missing_marketing_rate: "אחוז השיווק חסר",
  missing_vat_rate: "לא נמצא שיעור מע״מ לחודש",
  negative_base: "בסיס החיוב שלילי",
};

const formatPeriod = (year: number, month: number) =>
  `${String(month).padStart(2, "0")}/${year}`;

/** "3.50" → "3.5%". */
const formatRate = (rate: string) => `${Number(rate)}%`;

/** One Hebrew line per open month, for the save confirmation. */
export function describeRebill(
  result: FranchiseeBillingRebillResult,
): readonly string[] {
  const updated = result.updated.map((entry) => {
    const period = formatPeriod(entry.periodYear, entry.periodMonth);
    const rateChange =
      Number(entry.previousTierRate) === Number(entry.tierRate)
        ? ""
        : ` (מ-${formatRate(entry.previousTierRate)} ל-${formatRate(entry.tierRate)})`;
    return `החיוב הפתוח של ${period} חושב מחדש לפי ההגדרות החדשות${rateChange}.`;
  });
  const skipped = result.skipped.map(
    (entry) =>
      `החיוב הפתוח של ${formatPeriod(entry.periodYear, entry.periodMonth)} לא חושב מחדש: ${SKIP_REASON_LABELS[entry.reason]}.`,
  );
  return [...updated, ...skipped];
}

export interface RebillNotes {
  readonly lines: readonly string[];
  readonly error: string | null;
}

/** What the save confirmation says about the open months, from the PATCH body. */
export function readRebillNotes(responseBody: unknown): RebillNotes {
  const parsed = franchiseeRoyaltySaveResponseSchema.safeParse(responseBody);
  if (!parsed.success) {
    console.error("Invalid franchisee royalty save response:", {
      issues: parsed.error.issues,
    });
    return { lines: [], error: null };
  }
  const { billingRebill, billingRebillError } = parsed.data;
  return {
    lines: billingRebill ? describeRebill(billingRebill) : [],
    error: billingRebillError ?? null,
  };
}
