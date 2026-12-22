"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { ErrorNotice } from "@/components/hashavshevet/preview-notices";
import { EmptyBlock, LoadingBlock, QueryBoundary } from "@/components/hashavshevet/query-boundary";
import { RefreshStatus } from "@/components/pnl/refresh-status";
import { ReportTable } from "@/components/pnl/report-table";
import { ReportToolbar } from "@/components/pnl/report-toolbar";
import { useRefreshCompanies } from "@/components/pnl/use-refresh-companies";
import { pnlCopy } from "@/lib/pnl/copy";
import { monthLabel, type ReportView } from "@/lib/pnl/months";
import { usePnlCompanies, usePnlReport, type PnlCompaniesDto } from "@/queries/pnl";
import { pnlMonthSchema } from "@/schemas/pnl";

/** Company, month and view live in the URL, so a report can be bookmarked and "back" works. */
function useReportSelection(data: PnlCompaniesDto) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const company = data.companies.find((c) => c.id === params.get("company")) ?? data.companies[0];
  const month = pnlMonthSchema.safeParse(params.get("month")).data ?? data.defaultMonth;
  const view: ReportView = params.get("view") === "year" ? "year" : "recent";
  const select = (change: { company?: string; month?: string; view?: ReportView }) => {
    const next = new URLSearchParams({ company: company.id, month, view, ...change });
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  return { company, month, view, select };
}

function ReportScreen({ data }: { data: PnlCompaniesDto }) {
  const { company, month, view, select } = useReportSelection(data);
  const report = usePnlReport(company.id, month, view);
  const { run, progress } = useRefreshCompanies();
  const hasData = report.data?.columns.some((c) => c.hasData) ?? false;

  return (
    <div className="space-y-4">
      <ReportToolbar
        companies={data.companies}
        company={company}
        month={month}
        defaultMonth={data.defaultMonth}
        view={view}
        canEdit={data.canEdit}
        progress={progress}
        hasData={hasData}
        onCompany={(id) => select({ company: id })}
        onMonth={(m) => select({ month: m })}
        onView={(v) => select({ view: v })}
        onRefresh={() => run([company], month)}
        onRefreshAll={() => run(data.companies, month)}
      />
      <RefreshStatus company={company} canEdit={data.canEdit} />
      <QueryBoundary
        isPending={report.isPending}
        isError={report.isError}
        isEmpty={!hasData}
        onRetry={() => report.refetch()}
        loadingLabel={pnlCopy.loading}
        errorMessage={report.error?.message ?? pnlCopy.loadFailed}
        retryLabel={pnlCopy.retry}
        empty={<EmptyBlock title={pnlCopy.empty(monthLabel(month))} hint={data.canEdit ? pnlCopy.emptyHint : pnlCopy.emptyHintViewer} />}
      >
        {/* A new company or view starts folded as configured, with no movements open. */}
        {report.data && <ReportTable key={`${company.id} ${view}`} companyId={company.id} report={report.data} />}
      </QueryBoundary>
    </div>
  );
}

function PnlScreen() {
  const companies = usePnlCompanies();
  if (companies.isPending) return <LoadingBlock label={pnlCopy.loading} />;
  if (companies.isError) return <ErrorNotice message={companies.error.message} onRefresh={() => companies.refetch()} actionLabel={pnlCopy.retry} />;
  if (companies.data.companies.length === 0) return <EmptyBlock title={pnlCopy.noCompanies} />;
  return <ReportScreen data={companies.data} />;
}

/** Monthly P&L per franchisee company, from Hashavshevet's ledger. Needs the P&L permission, not a role. */
export default function PnlPage() {
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold">{pnlCopy.pageTitle}</h1>
        <p className="mt-1 text-muted-foreground">{pnlCopy.pageSubtitle}</p>
      </div>
      <Suspense fallback={<LoadingBlock label={pnlCopy.loading} />}>
        <PnlScreen />
      </Suspense>
    </div>
  );
}
