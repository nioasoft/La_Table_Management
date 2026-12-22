import { loadReportSource } from "@/data-access/pnl";
import { israelToday } from "@/lib/debt-aging/schedule";

import { buildReport, type PnlReport } from "./build-report";
import { historyOf } from "./flags";
import { lastFullMonth, reportColumns, type ReportView } from "./months";


/** Reads the months the report shows, and the year before each for what is missing or unusual. */
export async function loadReport(companyId: string, month: string, view: ReportView): Promise<PnlReport> {
  const columns = reportColumns(month, view);
  const months = [...new Set(columns.flatMap((c) => (c.kind === "month" ? [...c.months, ...historyOf(c.months[0])] : c.months)))];
  return buildReport({ ...(await loadReportSource(companyId, months)), month, view, flagUntil: lastFullMonth(israelToday()) });
}
