import { addDays, type IsWorkday } from "@/lib/debt-aging/schedule";

/** Day of the week (0 = Sunday) of an ISO date, without a local Date. */
function weekdayOf(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The latest day on or before `today` that falls on `weekday`. */
export function lastScheduledDay(today: string, weekday: number): string {
  return addDays(today, -((weekdayOf(today) - weekday + 7) % 7));
}

/**
 * A weekly report goes out once per week, on its day or on the first workday
 * after it (a holiday, or a run that failed).
 */
export function isReportDue(today: string, weekday: number, lastSentOn: string | null, isWorkday: IsWorkday): boolean {
  if (!isWorkday(today)) return false;
  return lastSentOn === null || lastSentOn < lastScheduledDay(today, weekday);
}
