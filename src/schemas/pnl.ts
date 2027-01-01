import { z } from "zod";

import { pnlCopy } from "@/lib/pnl/copy";
import { DEFAULT_VIEW, MONTH_SPANS } from "@/lib/pnl/months";

/** Inputs of the P&L screens. Shared by client and server. */

export const pnlMonthSchema = z.string({ error: pnlCopy.badMonth }).regex(/^20\d{2}-(0[1-9]|1[0-2])$/, pnlCopy.badMonth);

const accountKey = z.string().min(1, pnlCopy.badSettings).max(100, pnlCopy.badSettings);
const sectionId = z.string().min(1, pnlCopy.chooseSection).max(50, pnlCopy.badSettings);

const flag = z.enum(["0", "1"]).transform((v) => v === "1");

/** The columns beside the report month, as they travel in a query string. */
export const pnlViewSchema = z.object({
  span: z.enum(MONTH_SPANS).default(DEFAULT_VIEW.span),
  lastYear: flag.default(DEFAULT_VIEW.lastYear),
  ytd: flag.default(DEFAULT_VIEW.ytd),
});

export const pnlReportQuerySchema = pnlViewSchema.extend({ month: pnlMonthSchema });

/** The month all the restaurants are compared in. */
export const pnlOverviewQuerySchema = z.object({ month: pnlMonthSchema });

/** An approved month, for its viewers. */
export const pnlViewerReportQuerySchema = z.object({ month: pnlMonthSchema });

/** Approves a month for its viewers, or hides it from them again. */
export const pnlPublicationSchema = z.object({ month: pnlMonthSchema, approved: z.boolean() }).strict();

/** The restaurants a view-only user may see. */
export const userCompaniesSchema = z.object({ companyIds: z.array(z.string().min(1).max(100)).max(100) }).strict();

/** One account, or every account of a section, over the months of one column. */
export const pnlMovementsQuerySchema = z
  .object({
    accountKey: accountKey.optional(),
    sectionId: sectionId.optional(),
    from: pnlMonthSchema,
    to: pnlMonthSchema,
  })
  .refine((q) => (q.accountKey === undefined) !== (q.sectionId === undefined), pnlCopy.badSettings)
  // A column is never longer than a year.
  .refine((q) => q.from <= q.to && q.from.slice(0, 4) === q.to.slice(0, 4), pnlCopy.badMonth);

export const pnlRefreshSchema = z.object({ month: pnlMonthSchema }).strict();

export const pnlSortCodeSectionSchema = z
  .object({ sortCode: z.number().int().min(700).max(999), sectionId })
  .strict();

export const pnlSectionTargetSchema = z
  .object({
    sectionId,
    /** 0.31 = 31% of the revenue. null = no target. */
    maxShare: z.number(pnlCopy.badTarget).min(0.001, pnlCopy.badTarget).max(1, pnlCopy.badTarget).nullable(),
  })
  .strict();

export const pnlAccountSettingSchema = z
  .object({
    accountKey,
    /** Empty = back to the name in Hashavshevet. */
    displayName: z
      .string()
      .trim()
      .max(80, "השם ארוך מדי, עד 80 תווים")
      .transform((v) => v || null)
      .nullable(),
    /** null = the section of the account's sort code. */
    sectionId: sectionId.nullable(),
  })
  .strict();

const rentAmount = z.number(pnlCopy.rentBadPart).positive(pnlCopy.rentBadPart).max(1e7, pnlCopy.rentBadPart);
/** 0.03 = 3%. */
const rentShare = z.number(pnlCopy.rentBadPart).min(0.0001, pnlCopy.rentBadPart).max(1, pnlCopy.rentBadPart);
const rentBase = z.array(accountKey).min(1, pnlCopy.badSettings).max(50, pnlCopy.badSettings).nullable();

export const pnlRentPartSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fixed"), amount: rentAmount }).strict(),
  z.object({ kind: z.literal("percent"), share: rentShare, base: rentBase }).strict(),
  z.object({ kind: z.literal("greater"), amount: rentAmount, share: rentShare, base: rentBase }).strict(),
]);

/** A lease's terms from a month on. parts: null = remove them. */
export const pnlRentRuleSchema = z
  .object({
    accountKey,
    fromMonth: pnlMonthSchema,
    parts: z.array(pnlRentPartSchema).min(1, pnlCopy.rentBadPart).max(10, pnlCopy.badSettings).nullable(),
    fillMissing: z.boolean(),
  })
  .strict();

/** Reut's layer on one amount. All three empty = back to Hashavshevet. */
export const pnlCellSchema = z
  .object({
    accountKey,
    month: pnlMonthSchema,
    /** In Hashavshevet's sign: an expense is negative. */
    manualAmount: z.number(pnlCopy.badAmount).min(-1e9, pnlCopy.badAmount).max(1e9, pnlCopy.badAmount).nullable(),
    checked: z.boolean(),
    problem: z.boolean().default(false),
    note: z
      .string()
      .trim()
      .max(300, "ההערה ארוכה מדי, עד 300 תווים")
      .transform((v) => v || null)
      .nullable(),
  })
  .strict()
  .refine((c) => !(c.checked && c.problem), pnlCopy.badSettings);

/** The sections Reut also checks in software the system is not connected to. */
export const OUTSIDE_CHECK_SECTIONS = ["food", "labor"] as const;
export type OutsideCheckSection = (typeof OUTSIDE_CHECK_SECTIONS)[number];

export const pnlOutsideCheckSchema = z
  .object({ sectionId: z.enum(OUTSIDE_CHECK_SECTIONS, pnlCopy.badSettings), month: pnlMonthSchema, checked: z.boolean() })
  .strict();

export const pnlSettingsPatchSchema = z.union([pnlSortCodeSectionSchema, pnlSectionTargetSchema, pnlAccountSettingSchema, pnlRentRuleSchema]);

export type PnlSortCodeSection = z.infer<typeof pnlSortCodeSectionSchema>;
export type PnlSectionTarget = z.infer<typeof pnlSectionTargetSchema>;
export type PnlAccountSetting = z.infer<typeof pnlAccountSettingSchema>;
export type PnlRentRulePatch = z.infer<typeof pnlRentRuleSchema>;
export type PnlCellSetting = z.infer<typeof pnlCellSchema>;
export type PnlOutsideCheck = z.infer<typeof pnlOutsideCheckSchema>;
export type PnlPublicationChange = z.infer<typeof pnlPublicationSchema>;
export type PnlSettingsPatch = z.input<typeof pnlSettingsPatchSchema>;
