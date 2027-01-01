import { z } from "zod";

import { SUPPLIER_RULES } from "@/lib/agings/types";

/** Request bodies of the aging screens. Shared by client and server. */

const emailText = z
  .string()
  .trim()
  .max(254)
  .refine((v) => v === "" || z.email().safeParse(v).success, "כתובת המייל אינה תקינה")
  .transform((v) => v || null)
  .nullable();

/** An empty string is a real choice here: nobody. */
const emailList = z
  .string()
  .trim()
  .max(1000)
  .refine(
    (v) => v.split(",").map((a) => a.trim()).filter(Boolean).every((a) => z.email().safeParse(a).success),
    "אחת הכתובות אינה תקינה"
  );

const termsDays = z
  .number({ error: "ימי התשלום חייבים להיות מספר" })
  .int("ימי התשלום חייבים להיות מספר שלם")
  .min(0, "ימי התשלום חייבים להיות בין 0 ל-180")
  .max(180, "ימי התשלום חייבים להיות בין 0 ל-180")
  .nullable();

const id = z.string().min(1).max(100);

export const agingSyncSchema = z.object({ companyId: id }).strict();

export const agingCompanyPatchSchema = z
  .object({ sendingEnabled: z.boolean().optional(), reportEmail: emailText.optional() })
  .strict();

export const agingAccountPatchSchema = z
  .object({
    companyId: id,
    accountKey: z.string().min(1).max(100),
    clientId: id.nullable().optional(),
    counterCompanyId: id.nullable().optional(),
    email: emailText.optional(),
    termsDays: termsDays.optional(),
    paused: z.boolean().optional(),
  })
  .strict();

export const agingClientPatchSchema = z
  .object({ paymentEmail: emailText.optional(), termsDays: termsDays.optional(), paused: z.boolean().optional() })
  .strict();

export const agingSettingsPatchSchema = z
  .object({
    sendingEnabled: z.boolean().optional(),
    reportTo: emailList.optional(),
    reportCc: emailList.optional(),
    monthDay: z
      .number({ error: "יום השליחה חייב להיות מספר" })
      .int("יום השליחה חייב להיות מספר שלם")
      .min(1, "יום השליחה חייב להיות בין 1 ל-28")
      .max(28, "יום השליחה חייב להיות בין 1 ל-28")
      .optional(),
    supplierRule: z.enum(SUPPLIER_RULES).optional(),
    supplierPaymentDay: z
      .number({ error: "יום התשלום חייב להיות מספר" })
      .int("יום התשלום חייב להיות מספר שלם")
      .min(1, "יום התשלום חייב להיות בין 1 ל-28")
      .max(28, "יום התשלום חייב להיות בין 1 ל-28")
      .optional(),
  })
  .strict();

export type AgingCompanyPatch = z.input<typeof agingCompanyPatchSchema>;
export type AgingAccountPatch = z.input<typeof agingAccountPatchSchema>;
export type AgingClientPatch = z.input<typeof agingClientPatchSchema>;
export type AgingSettingsPatch = z.input<typeof agingSettingsPatchSchema>;
