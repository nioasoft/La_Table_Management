import { NextResponse } from "next/server";

import { shortCompanyName } from "@/lib/debt-aging/copy";

import type { PnlReport } from "./build-report";
import { pnlCopy } from "./copy";
import { reportWorkbook } from "./excel";

/** The report as a downloaded Excel file, named after the restaurant and the month. */
export function excelResponse(report: PnlReport, companyName: string): NextResponse {
  const name = shortCompanyName(companyName);
  const fileName = encodeURIComponent(`${pnlCopy.pageTitle} ${name} ${report.month}.xlsx`);
  return new NextResponse(Buffer.from(reportWorkbook(report, name)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="pnl-${report.month}.xlsx"; filename*=UTF-8''${fileName}`,
      "Cache-Control": "private, no-store",
    },
  });
}
