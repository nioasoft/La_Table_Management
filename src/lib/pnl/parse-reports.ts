import { z } from "zod";

/**
 * Rows of Hashavshevet's ledger ("כרטסת") and trial balance ("מאזן") reports.
 * The P&L month is the VALUE date (תאריך ערך): a November electricity invoice
 * typed in December carries a 30/11 value date. Dates arrive as
 * "YYYY-MM-DDT00:00:00.000Z" and are cut as text, never parsed into a Date.
 */

/** Year-end entry that zeroes every P&L account of a closed year. Part of the books, never of the report. */
const YEAR_CLOSING_DETAILS = "יתרת סגירה";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}/);
const reference = z.union([z.number(), z.string()]).nullish();

const ledgerRowSchema = z.object({
  "מפתח חשבון": z.string().min(1),
  "שם חשבון": z.string(),
  'ס"ת': z.string().nullish(),
  תאריך: isoDate,
  "תאריך ערך": isoDate,
  "אסמכתא 1": reference,
  "אסמכתא 2": reference,
  פרטים: z.string().nullish(),
  "סכום שקל": z.number(),
});

const balanceRowSchema = z.object({
  "קוד מיון": z.number().int(),
  "מפתח חשבון": z.string().min(1),
  "שם החשבון": z.string(),
  יתרה: z.number(),
});

export interface LedgerMovement {
  accountKey: string;
  accountName: string;
  docType: string | null;
  docDate: string;
  valueDate: string;
  /** YYYY-MM of the value date. */
  month: string;
  reference1: string | null;
  reference2: string | null;
  details: string | null;
  /** The other side of the entry; blank on compound entries. */
  counterKey: string | null;
  counterName: string | null;
  /** As in Hashavshevet: income positive, expense negative. */
  amount: number;
  isYearClosing: boolean;
}

export interface BalanceAccount {
  accountKey: string;
  name: string;
  sortCode: number;
  balance: number;
}

function trimKeys(row: unknown): unknown {
  if (row === null || typeof row !== "object" || Array.isArray(row)) return row;
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k.trim(), v]));
}

function parseRow<T>(schema: z.ZodType<T>, raw: unknown, index: number, reportName: string): T {
  const parsed = schema.safeParse(trimKeys(raw));
  if (parsed.success) return parsed.data;
  const field = parsed.error.issues[0]?.path.join(".") ?? "";
  throw new Error(`דוח ${reportName} מחשבשבת חזר במבנה לא מוכר (שורה ${index + 1}, שדה ${field})`);
}

/**
 * The counter account's two columns. The report's author names them, so they
 * are found by "נגדי": the one that also says "שם" is the name, the other the key.
 */
function counterAccount(raw: unknown): Pick<LedgerMovement, "counterKey" | "counterName"> {
  const columns = Object.entries(trimKeys(raw) as Record<string, unknown>).filter(([column]) => column.includes("נגדי"));
  const valueOf = (isName: boolean) => {
    const value = columns.find(([column]) => column.includes("שם") === isName)?.[1];
    return typeof value === "string" || typeof value === "number" ? String(value).trim() || null : null;
  };
  return { counterKey: valueOf(false), counterName: valueOf(true) };
}

const textOrNull = (v: string | null | undefined): string | null => v?.trim() || null;

/** Hashavshevet fills an empty reference with 0. */
function referenceOrNull(v: number | string | null | undefined): string | null {
  const text = v === null || v === undefined ? "" : String(v).trim();
  return text === "" || text === "0" ? null : text;
}

export function parseLedgerRows(rows: readonly unknown[]): LedgerMovement[] {
  return rows.map((raw, i) => {
    const row = parseRow(ledgerRowSchema, raw, i, "הכרטסת");
    const valueDate = row["תאריך ערך"].slice(0, 10);
    const details = textOrNull(row.פרטים);
    return {
      accountKey: row["מפתח חשבון"].trim(),
      accountName: row["שם חשבון"].trim(),
      docType: textOrNull(row['ס"ת']),
      docDate: row.תאריך.slice(0, 10),
      valueDate,
      month: valueDate.slice(0, 7),
      reference1: referenceOrNull(row["אסמכתא 1"]),
      reference2: referenceOrNull(row["אסמכתא 2"]),
      details,
      ...counterAccount(raw),
      amount: row["סכום שקל"],
      isYearClosing: details === YEAR_CLOSING_DETAILS && valueDate.endsWith("-12-31"),
    };
  });
}

export function parseTrialBalanceRows(rows: readonly unknown[]): BalanceAccount[] {
  return rows.map((raw, i) => {
    const row = parseRow(balanceRowSchema, raw, i, "המאזן");
    return {
      accountKey: row["מפתח חשבון"].trim(),
      name: row["שם החשבון"].trim(),
      sortCode: row["קוד מיון"],
      balance: row.יתרה,
    };
  });
}
