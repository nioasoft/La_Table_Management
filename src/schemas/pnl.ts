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

export const pnlSettingsPatchSchema = z.union([pnlSortCodeSectionSchema, pnlAccountSettingSchema]);

export type PnlSortCodeSection = z.infer<typeof pnlSortCodeSectionSchema>;
export type PnlAccountSetting = z.infer<typeof pnlAccountSettingSchema>;
export type PnlSettingsPatch = z.input<typeof pnlSettingsPatchSchema>;
