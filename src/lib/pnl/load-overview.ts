import { listPnlCompanies, loadReportSource } from "@/data-access/pnl";
import { israelToday } from "@/lib/debt-aging/schedule";

import { buildReport } from "./build-report";
import { lastFullMonth, type ReportView } from "./months";
import { buildOverview, type OverviewSource, type PnlOverview } from "./overview";

const ONE_MONTH: ReportView = { span: "1", lastYear: false, ytd: false };

/** Built from the same report engine as each restaurant's own report, so the two can not disagree. */
export async function loadOverview(month: string): Promise<PnlOverview> {
  const flagUntil = lastFullMonth(israelToday());
  const companies = await listPnlCompanies();
  const sources = await Promise.all(
    companies.map(async ({ id, nameHe }): Promise<OverviewSource> => {
      const source = await loadReportSource(id, [month]);
      return {
        id,
        name: nameHe,
        report: buildReport({ ...source, month, view: ONE_MONTH, flagUntil }),
        positions: new Map(source.sections.map((s) => [s.id, s.position])),
      };
    })
  );
  return buildOverview(month, sources);
}
