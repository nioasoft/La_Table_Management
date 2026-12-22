/** Months are "YYYY-MM" text all the way: no Date object, so no UTC shift. */

const HEBREW_MONTHS = [
  "ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני",
  "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר",
];
const RECENT_MONTHS = 4;

export type ReportView = "recent" | "year";

export interface ColumnSpec {
  key: string;
  kind: "month" | "prevYear" | "ytd";
  /** The months this column adds up. */
  months: string[];
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export const yearOf = (month: string): number => Number(month.slice(0, 4));

/** The month before the one `today` (Israel-local YYYY-MM-DD) is in. */
export const lastFullMonth = (today: string): string => addMonths(today.slice(0, 7), -1);

export function monthLabel(month: string): string {
  return `${HEBREW_MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

function monthsOfYearUpTo(month: string): string[] {
  const count = Number(month.slice(5, 7));
  return Array.from({ length: count }, (_, i) => addMonths(month, i + 1 - count));
}

const single = (month: string): ColumnSpec => ({ key: month, kind: "month", months: [month] });

export function reportColumns(month: string, view: ReportView): ColumnSpec[] {
  const ytd: ColumnSpec = { key: "ytd", kind: "ytd", months: monthsOfYearUpTo(month) };
  if (view === "year") return [...ytd.months.map(single), ytd];
  const recent = Array.from({ length: RECENT_MONTHS }, (_, i) => single(addMonths(month, i + 1 - RECENT_MONTHS)));
  return [...recent, { key: "prev-year", kind: "prevYear", months: [addMonths(month, -12)] }, ytd];
}
