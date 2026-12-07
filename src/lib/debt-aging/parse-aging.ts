import { z } from "zod";

/**
 * Hashavshevet's aging report ("גיול חובות") returns ONE row per account:
 * the total open balance plus the date and reference of the oldest open
 * movement. A negative balance means the account owes us. Some column names
 * come with a leading space, so keys are trimmed before validation.
 */
const agingRowSchema = z.object({
  חשבון: z.string(),
  תאריך: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  "סכום פתוח": z.number(),
  "אסמ-1": z.union([z.number(), z.string()]).nullish(),
});

export interface AgingDebt {
  accountKey: string;
  /** Positive = the supplier owes us; negative = a credit in the supplier's favour. */
  openAmount: number;
  oldestOpenDate: string;
  oldestReference: string | null;
}

function trimKeys(row: unknown): unknown {
  if (row === null || typeof row !== "object" || Array.isArray(row)) return row;
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k.trim(), v]));
}

export function parseAgingRows(rows: readonly unknown[]): AgingDebt[] {
  const debts: AgingDebt[] = [];
  rows.forEach((raw, i) => {
    const parsed = agingRowSchema.safeParse(trimKeys(raw));
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path.join(".") ?? "";
      throw new Error(`דוח הגיול מחשבשבת חזר במבנה לא מוכר (שורה ${i + 1}, שדה ${field})`);
    }
    const row = parsed.data;
    const openAmount = Math.round(-row["סכום פתוח"] * 100) / 100;
    if (openAmount === 0) return;
    const ref = row["אסמ-1"];
    debts.push({
      accountKey: row.חשבון.trim(),
      openAmount,
      oldestOpenDate: row.תאריך.slice(0, 10),
      oldestReference: ref === null || ref === undefined ? null : String(ref),
    });
  });
  return debts;
}
