import { z } from "zod";

/** Request bodies of the debt-aging screen. Shared by client and server. */

export const debtCompanyPatchSchema = z
  .object({ remindersEnabled: z.boolean({ error: "יש לבחור אם התזכורות פעילות" }) })
  .strict();

export const debtSupplierPatchSchema = z
  .object({ paused: z.boolean({ error: "יש לבחור אם להשהות את התזכורות" }) })
  .strict();

export type DebtCompanyPatch = z.infer<typeof debtCompanyPatchSchema>;
export type DebtSupplierPatch = z.infer<typeof debtSupplierPatchSchema>;

/** Supplier card "מייל הנהלת חשבונות". Empty or null clears it: reminders then go to the contact email. */
export const paymentEmailSchema = z
  .string()
  .trim()
  .max(254)
  .refine((v) => v === "" || z.email().safeParse(v).success, "מייל הנהלת חשבונות אינו תקין")
  .nullable();

/**
 * Supplier card "יום תשלום קבוע בחודש": 1–31, or empty/null for plain שוטף+30.
 * The form sends a string; the API may also get a number.
 */
export const paymentDaySchema = z.preprocess(
  (v) => {
    if (typeof v === "string") return v.trim() === "" ? null : Number(v.trim());
    return v === undefined ? null : v;
  },
  z
    .number({ error: "יום התשלום חייב להיות מספר בין 1 ל-31" })
    .int("יום התשלום חייב להיות מספר שלם")
    .min(1, "יום התשלום חייב להיות בין 1 ל-31")
    .max(31, "יום התשלום חייב להיות בין 1 ל-31")
    .nullable()
);
