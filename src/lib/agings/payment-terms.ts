import { addDays, dueDateFor } from "@/lib/debt-aging/schedule";

/** Reut, 2026-12-31: a customer with no terms on the card is שוטף+30. */
export const DEFAULT_TERMS_DAYS = 30;
/** Reut, 2026-12-31: the first email goes out two days after the payment date. */
export const DAYS_AFTER_DUE = 2;

const TERMS = /^(?:שוטף|ש)\s*(?:(?:\+|פלוס|ועוד)?\s*(\d{1,3}))?(?:\s*(?:יום|ימים))?$/;
const BARE_DAYS = /^\+?\s*(\d{1,3})(?:\s*(?:יום|ימים))?$/;

/** "שוטף + 30" → 30, "שוטף" → 0, "45" → 45. null = text that says something else. */
export function parsePaymentTerms(text: string | null): number | null {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  const match = TERMS.exec(clean) ?? BARE_DAYS.exec(clean);
  if (!match) return null;
  const days = match[1] === undefined ? 0 : Number(match[1]);
  return days <= 180 ? days : null;
}

/** The last day of the month `months` after the invoice's month. */
export function monthEnd(invoiceDate: string, months: number): string {
  const [y, m] = invoiceDate.split("-").map(Number);
  const index = y * 12 + (m - 1) + months - 1;
  const first = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;
  return dueDateFor(first);
}

/**
 * שוטף+N as Reut counts it: full months are month ends (30/09 with +30 is
 * 31/10, +60 is 30/11); any other number is days after the invoice's month end.
 */
export function dueDateByTerms(invoiceDate: string, termsDays: number): string {
  if (termsDays % 30 === 0) return monthEnd(invoiceDate, termsDays / 30);
  return addDays(monthEnd(invoiceDate, 0), termsDays);
}

export function firstCustomerReminder(invoiceDate: string, termsDays: number): string {
  return addDays(dueDateByTerms(invoiceDate, termsDays), DAYS_AFTER_DUE);
}
