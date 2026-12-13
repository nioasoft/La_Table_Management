/**
 * Builds the variables of the agreement-expiry reminder email.
 *
 * A reminder created from `franchisee_important_date` stores the REMINDER date
 * (endDate − reminderMonthsBefore) in `reminderDate`, not the date the
 * agreement ends. The email must still name the real end date, the real notice
 * period and the days left until the end — otherwise it says "the agreement
 * ends on 1.11.2026, 0 days left" when 1.11.2026 is only the notice deadline
 * and the agreement ends on 1.5.2027.
 */

const DAY_MS = 1000 * 60 * 60 * 24;

/** Parse a YYYY-MM-DD date as a calendar day (UTC midnight, no TZ drift). */
function dayNumber(ymd: string): number {
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/** Format a YYYY-MM-DD date as d.m.yyyy, the way the office writes dates. */
export function formatHebrewDay(ymd: string): string {
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number);
  return `${d}.${m}.${y}`;
}

export interface AgreementExpiryInput {
  /** franchisee_reminder.reminder_date */
  reminderDate: string;
  /** The important date the reminder came from, when it came from one. */
  importantDate: { endDate: string; reminderDate: string } | null;
  /** Fallback notice period (days) for reminders created from franchisee fields. */
  fallbackNoticeDays: number;
  /** Today as local YYYY-MM-DD. */
  today: string;
}

export interface AgreementExpiryDates {
  expiryDate: string;
  advanceNoticeDays: number;
  daysRemaining: number;
}

export function computeAgreementExpiryDates(
  input: AgreementExpiryInput
): AgreementExpiryDates {
  const { importantDate, today } = input;
  const expiry = importantDate?.endDate ?? input.reminderDate;
  const advanceNoticeDays = importantDate
    ? Math.max(0, dayNumber(importantDate.endDate) - dayNumber(importantDate.reminderDate))
    : input.fallbackNoticeDays;

  return {
    expiryDate: formatHebrewDay(expiry),
    advanceNoticeDays,
    daysRemaining: Math.max(0, dayNumber(expiry) - dayNumber(today)),
  };
}
