import { addDays, daysBetween, type IsWorkday } from "@/lib/debt-aging/schedule";

/**
 * How long after its day a report may still go out: enough for a holiday week
 * or a run that failed, and short enough that switching the sending on early in
 * a month does not send last month's report.
 */
const CATCH_UP_DAYS = 10;

/** The latest day on or before `today` that is day `monthDay` (1 to 28) of its month. */
export function lastScheduledDay(today: string, monthDay: number): string {
  const inMonthOf = (iso: string) => `${iso.slice(0, 7)}-${String(monthDay).padStart(2, "0")}`;
  const thisMonth = inMonthOf(today);
  return thisMonth <= today ? thisMonth : inMonthOf(addDays(`${today.slice(0, 7)}-01`, -1));
}

/** A monthly report goes out once per month, on its day or on the first workday after it. */
export function isReportDue(today: string, monthDay: number, lastSentOn: string | null, isWorkday: IsWorkday): boolean {
  if (!isWorkday(today)) return false;
  const scheduled = lastScheduledDay(today, monthDay);
  return daysBetween(scheduled, today) <= CATCH_UP_DAYS && (lastSentOn === null || lastSentOn < scheduled);
}
