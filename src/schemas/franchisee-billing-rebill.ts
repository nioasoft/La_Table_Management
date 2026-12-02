import { z } from "zod";

/**
 * Why a draft row kept its old figures after a royalty settings save. Each one
 * also blocks the month's lock, so the billing screen still explains it there.
 */
export const rebillSkipReasonSchema = z.enum([
  "inactive_franchisee",
  "unconfirmed_tiers",
  "missing_marketing_rate",
  "missing_vat_rate",
  "negative_base",
]);

const periodSchema = {
  periodYear: z.number().int(),
  periodMonth: z.number().int().min(1).max(12),
};

/**
 * What a royalty settings save did to the franchisee's open (draft) billing
 * rows. Returned by `PATCH /api/franchisees/[franchiseeId]` as `billingRebill`.
 */
export const franchiseeBillingRebillResultSchema = z.object({
  updated: z.array(
    z.object({
      ...periodSchema,
      previousTierRate: z.string(),
      tierRate: z.string(),
    }),
  ),
  skipped: z.array(
    z.object({
      ...periodSchema,
      reason: rebillSkipReasonSchema,
    }),
  ),
});

/** The rebill part of the franchisee PATCH response, as the editor reads it. */
export const franchiseeRoyaltySaveResponseSchema = z.object({
  billingRebill: franchiseeBillingRebillResultSchema.optional(),
  billingRebillError: z.string().optional(),
});

export type RebillSkipReason = z.infer<typeof rebillSkipReasonSchema>;
export type FranchiseeBillingRebillResult = z.infer<
  typeof franchiseeBillingRebillResultSchema
>;
