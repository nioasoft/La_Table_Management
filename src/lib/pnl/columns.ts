import type { PnlReport } from "./build-report";
import { pnlCopy } from "./copy";
import { monthLabel, yearOf } from "./months";

export function columnLabel(column: PnlReport["columns"][number]): string {
  return column.kind === "ytd" ? pnlCopy.ytdColumn(yearOf(column.months[0])) : monthLabel(column.months[0]);
}
