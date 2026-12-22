/** Months are "YYYY-MM" text all the way: no Date object, so no UTC shift. */

const HEBREW_MONTHS = [
  "ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני",
  "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר",
];

/** How many months back the report can show; "year" = January up to the report month. */
export const MONTH_SPANS = ["1", "2", "3", "4", "6", "12", "year"] as const;
export type MonthSpan = (typeof MONTH_SPANS)[number];

/** Which columns stand beside the report month. */
export interface ReportView {
  span: MonthSpan;
  /** The report month, a year earlier. */
  lastYear: boolean;
  /** The year so far. */
  ytd: boolean;
}

export const DEFAULT_VIEW: ReportView = { span: "4", lastYear: true, ytd: true };
/** What the Excel file always holds, whatever the screen shows. */
export const EXPORT_VIEW: ReportView = { span: "year", lastYear: false, ytd: true };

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
  const span = Number(view.span);
  const months = view.span === "year" ? ytd.months : Array.from({ length: span }, (_, i) => addMonths(month, i + 1 - span));
  return [
    ...months.map(single),
    ...(view.lastYear ? [{ key: "prev-year", kind: "prevYear" as const, months: [addMonths(month, -12)] }] : []),
    ...(view.ytd ? [ytd] : []),
  ];
}
