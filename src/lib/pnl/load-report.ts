import { loadReportSource } from "@/data-access/pnl";

import { buildReport, type PnlReport } from "./build-report";
import { reportColumns, type ReportView } from "./months";

/** Reads only the months the report shows, and builds it. */
export async function loadReport(companyId: string, month: string, view: ReportView): Promise<PnlReport> {
  const months = [...new Set(reportColumns(month, view).flatMap((c) => c.months))];
  return buildReport({ ...(await loadReportSource(companyId, months)), month, view });
}
