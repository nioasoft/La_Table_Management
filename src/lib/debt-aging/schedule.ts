import { isIsraelWorkday } from "@/lib/israel-workday";

/**
 * Payment-reminder calendar for supplier commission debts (Reut, 2026-12-02).
 *
 * Due date is שוטף+30 from the oldest open invoice: the last day of the month
 * after that invoice's month. Reminders go out on the due date, then after 5,
 * 4, 3 and 2 more business days, then every business day until the debt is
 * paid. Fridays, Saturdays and Israeli holidays are neither sent on nor
 * counted (Reut, 2026-12-13).
 *
 * A supplier with a fixed payment day (Asaf, 2026-12-06: "always pays on the
 * 5th") is expected on that day of the month, never before שוטף+30, and the
 * first reminder goes out the day after it.
 *
 * Every date here is an Israel calendar date as a YYYY-MM-DD string. Date
 * objects are only used in UTC for day arithmetic, never through local time.
 */

const DAY_MS = 86_400_000;
/** Business days after the first reminder that get one before the daily phase starts. */
const FIXED_SLOTS: readonly number[] = [0, 5, 9, 12];
/** From this many business days after the first reminder, one goes out every business day. */
const DAILY_FROM = 14;
/** A run of non-workdays longer than this would mean a broken calendar. */
const MAX_WORKDAY_SEARCH = 30;

export type IsWorkday = (isoDate: string) => boolean;

export type ReminderReason = "not_due" | "already_sent" | "not_workday" | "send";

export interface ReminderDecision {
  send: boolean;
  reason: ReminderReason;
  /** The next calendar day a reminder would go out, moved to a workday. */
  nextDate: string;
}

export interface ReminderInput {
  /** Day one of the calendar: the date of the first reminder. */
  startDate: string;
  today: string;
  lastSentOn: string | null;
  isWorkday: IsWorkday;
}

function toUtcMs(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms: number): string {
  const d = new Date(ms);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${mm}-${dd}`;
}

export function addDays(iso: string, days: number): string {
  return fromUtcMs(toUtcMs(iso) + days * DAY_MS);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

/**
 * שוטף+30 as Reut counts it: the last day of the month after the invoice
 * month (30/09 → 31/10, 31/01 → 28/02), not month end plus 30 days.
 */
export function dueDateFor(invoiceDate: string): string {
  const [y, m] = invoiceDate.split("-").map(Number);
  return fromUtcMs(Date.UTC(y, m + 1, 0));
}

/** `day` (1–31) in the given month; 31 in a 30-day month means its last day. */
function dayInMonth(year: number, month: number, day: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return fromUtcMs(Date.UTC(year, month - 1, Math.min(day, last)));
}

/**
 * When payment is expected: שוטף+30, or the supplier's own payment day on or
 * after it. A payment day never moves the date earlier.
 */
export function expectedPaymentDate(invoiceDate: string, paymentDay: number | null): string {
  const standard = dueDateFor(invoiceDate);
  if (paymentDay === null) return standard;
  const [y, m] = standard.split("-").map(Number);
  const sameMonth = dayInMonth(y, m, paymentDay);
  if (sameMonth >= standard) return sameMonth;
  return m === 12 ? dayInMonth(y + 1, 1, paymentDay) : dayInMonth(y, m + 1, paymentDay);
}

/** The first reminder: the due date itself, or the day after the supplier's payment day. */
export function firstReminderDate(invoiceDate: string, paymentDay: number | null): string {
  const expected = expectedPaymentDate(invoiceDate, paymentDay);
  return paymentDay === null ? expected : addDays(expected, 1);
}

/** Whether a reminder belongs on business day `n` of the calendar (0 = the first reminder). */
export function isReminderSlot(n: number): boolean {
  return n >= DAILY_FROM || FIXED_SLOTS.includes(n);
}

function nextWorkdayOnOrAfter(day: string, isWorkday: IsWorkday): string {
  for (let i = 0; i <= MAX_WORKDAY_SEARCH; i++) {
    const candidate = addDays(day, i);
    if (isWorkday(candidate)) return candidate;
  }
  return day;
}

function lastWorkdayOnOrBefore(day: string, isWorkday: IsWorkday): string {
  for (let i = 0; i <= MAX_WORKDAY_SEARCH; i++) {
    const candidate = addDays(day, -i);
    if (isWorkday(candidate)) return candidate;
  }
  return day;
}

/**
 * The reminder days of a calendar, counted in business days (Reut, 2026-12-13:
 * "זה במיספור של הימים"): the first business day on or after `startDate`, then
 * 5, 4, 3 and 2 business days apart. `dailyFrom` is the first day of the daily phase.
 */
function calendarSlots(startDate: string, isWorkday: IsWorkday): { fixed: string[]; dailyFrom: string } {
  const fixed: string[] = [];
  let day = nextWorkdayOnOrAfter(startDate, isWorkday);
  for (let n = 0; n < DAILY_FROM; n++) {
    if (FIXED_SLOTS.includes(n)) fixed.push(day);
    day = nextWorkdayOnOrAfter(addDays(day, 1), isWorkday);
  }
  return { fixed, dailyFrom: day };
}

/** The last reminder day on or before `today`, or null before the first one. */
export function latestSlotOnOrBefore(startDate: string, today: string, isWorkday: IsWorkday): string | null {
  const { fixed, dailyFrom } = calendarSlots(startDate, isWorkday);
  if (today >= dailyFrom) return lastWorkdayOnOrBefore(today, isWorkday);
  return fixed.filter((d) => d <= today).at(-1) ?? null;
}

function firstSlotAfter(startDate: string, day: string, isWorkday: IsWorkday): string {
  const { fixed, dailyFrom } = calendarSlots(startDate, isWorkday);
  const nextFixed = fixed.find((d) => d > day);
  if (nextFixed) return nextFixed;
  return dailyFrom > day ? dailyFrom : nextWorkdayOnOrAfter(addDays(day, 1), isWorkday);
}

/**
 * Whether today's run should email this supplier. Reminders go out only on
 * business days; a slot the cron missed is caught up once on the next one, and
 * never more than one email per day.
 */
export function reminderDecision({ startDate, today, lastSentOn, isWorkday }: ReminderInput): ReminderDecision {
  if (today < startDate) {
    return { send: false, reason: "not_due", nextDate: nextWorkdayOnOrAfter(startDate, isWorkday) };
  }
  const slot = latestSlotOnOrBefore(startDate, today, isWorkday);
  if (slot !== null && lastSentOn !== null && lastSentOn >= slot) {
    return { send: false, reason: "already_sent", nextDate: firstSlotAfter(startDate, today, isWorkday) };
  }
  if (!isWorkday(today) || slot === null) {
    return { send: false, reason: "not_workday", nextDate: nextWorkdayOnOrAfter(addDays(today, 1), isWorkday) };
  }
  return { send: true, reason: "send", nextDate: today };
}

/** Today's calendar date in Israel, whatever the server's timezone. */
export function israelToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Sun–Thu and not a Yom Tov in Israel. */
export const isIsraelWorkdayIso: IsWorkday = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return isIsraelWorkday(new Date(y, m - 1, d, 12));
};
