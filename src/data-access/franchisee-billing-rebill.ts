import { and, desc, eq, lte } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import * as schema from "@/db/schema";
import { billingNotExported } from "@/data-access/franchisee-billing-exported";
import type {
  RebillDraftRow,
  RebillOperations,
  RebillRowUpdate,
  RebillStore,
} from "@/lib/franchisee-billing-rebill";

type RebillDatabase = NodePgDatabase<typeof schema>;

/** Only a draft that never reached Hashavshevet may be recalculated. */
const rewritableDraft = () =>
  and(eq(schema.franchiseeBilling.status, "draft"), billingNotExported());

function loadDraftRowsForUpdate(
  database: Pick<RebillDatabase, "select">,
  franchiseeId: string,
): Promise<RebillDraftRow[]> {
  const billing = schema.franchiseeBilling;
  return database
    .select({
      id: billing.id,
      periodYear: billing.periodYear,
      periodMonth: billing.periodMonth,
      receipts: billing.receipts,
      tips: billing.tips,
      includeTips: billing.includeTips,
      discountRatePoints: billing.discountRatePoints,
      grossBase: billing.grossBase,
      netBase: billing.netBase,
      tierRate: billing.tierRate,
      effectiveRate: billing.effectiveRate,
      royaltyFull: billing.royaltyFull,
      royalty: billing.royalty,
      discountValue: billing.discountValue,
      marketing: billing.marketing,
      subtotal: billing.subtotal,
      total: billing.total,
    })
    .from(billing)
    .where(and(eq(billing.franchiseeId, franchiseeId), rewritableDraft()))
    .orderBy(billing.periodYear, billing.periodMonth)
    .for("update");
}

async function updateDraft(
  database: Pick<RebillDatabase, "update">,
  update: RebillRowUpdate,
): Promise<boolean> {
  const [updated] = await database
    .update(schema.franchiseeBilling)
    .set({ ...update.values, includeTips: update.includeTips })
    .where(and(eq(schema.franchiseeBilling.id, update.id), rewritableDraft()))
    .returning({ id: schema.franchiseeBilling.id });
  return Boolean(updated);
}

function rebillStore(database: RebillDatabase): RebillStore {
  return {
    loadSettings: async (franchiseeId) => {
      const [row] = await database
        .select({
          isActive: schema.franchisee.isActive,
          status: schema.franchisee.status,
          royaltyTiers: schema.franchisee.royaltyTiers,
          royaltyTiersConfirmed: schema.franchisee.royaltyTiersConfirmed,
          royaltyTierBasis: schema.franchisee.royaltyTierBasis,
          royaltyIncludeTips: schema.franchisee.royaltyIncludeTips,
          marketingFeeRate: schema.franchisee.marketingFeeRate,
        })
        .from(schema.franchisee)
        .where(eq(schema.franchisee.id, franchiseeId))
        .limit(1);
      return row ?? null;
    },
    loadDraftRowsForUpdate: (franchiseeId) =>
      loadDraftRowsForUpdate(database, franchiseeId),
    // The same rate the month lock validates against, so a recalculated row
    // always passes the lock's check.
    loadVatRate: async (period) => {
      const periodStart = `${period.year}-${String(period.month).padStart(2, "0")}-01`;
      const [row] = await database
        .select({ rate: schema.vatRate.rate })
        .from(schema.vatRate)
        .where(lte(schema.vatRate.effectiveFrom, periodStart))
        .orderBy(desc(schema.vatRate.effectiveFrom))
        .limit(1);
      return row ? Number(row.rate) : null;
    },
    updateDraft: (update) => updateDraft(database, update),
  };
}

export async function createFranchiseeBillingRebillOperations(): Promise<RebillOperations> {
  const { database } = await import("@/db");
  return {
    withTransaction: (work) =>
      database.transaction((tx) => work(rebillStore(tx))),
  };
}
