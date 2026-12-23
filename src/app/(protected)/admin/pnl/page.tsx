"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { ErrorNotice } from "@/components/hashavshevet/preview-notices";
import { EmptyBlock, LoadingBlock, QueryBoundary } from "@/components/hashavshevet/query-boundary";
import { PublicationBar } from "@/components/pnl/publication-bar";
import { CompanyChooser } from "@/components/pnl/company-chooser";
import { RefreshStatus } from "@/components/pnl/refresh-status";
import { ReportTable } from "@/components/pnl/report-table";
import { ReportToolbar } from "@/components/pnl/report-toolbar";
import { RevenueCheckCard } from "@/components/pnl/revenue-check-card";
import { useRefreshCompanies } from "@/components/pnl/use-refresh-companies";
import { shortCompanyName } from "@/lib/debt-aging/copy";
import { pnlCopy } from "@/lib/pnl/copy";
import { DEFAULT_VIEW, monthLabel, type ReportView } from "@/lib/pnl/months";
import { usePnlCompanies, usePnlReport, viewParams, type PnlCompaniesDto, type PnlCompanyDto } from "@/queries/pnl";
import { pnlMonthSchema, pnlViewSchema } from "@/schemas/pnl";

const VIEW_KEY = "pnl.view";

/** The columns this person chose last, so the report opens on them next time. */
function rememberView(view: ReportView): void {
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify(viewParams(view)));
  } catch (err) {
    console.warn("P&L view was not remembered", err);
  }
}

function readView(params: URLSearchParams): ReportView {
  if (params.has("span")) return pnlViewSchema.safeParse(Object.fromEntries(params)).data ?? DEFAULT_VIEW;
  try {
    return pnlViewSchema.safeParse(JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}")).data ?? DEFAULT_VIEW;
  } catch {
    return DEFAULT_VIEW;
  }
}

/** Company, month and view live in the URL, so a report can be bookmarked and "back" works. */
function useReportSelection(data: PnlCompaniesDto, company: PnlCompanyDto) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const month = pnlMonthSchema.safeParse(params.get("month")).data ?? data.defaultMonth;
  const view = readView(params);
  const select = (change: { company?: string; month?: string; view?: ReportView }) => {
    const next = new URLSearchParams({
      company: change.company ?? company.id,
      month: change.month ?? month,
      ...viewParams(change.view ?? view),
    });
    if (change.view) rememberView(change.view);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  return { company, month, view, select };
}

function ReportScreen({ data, company }: { data: PnlCompaniesDto; company: PnlCompanyDto }) {
  const { month, view, select } = useReportSelection(data, company);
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
        {/* A new company, month or view starts folded as configured, with no movements open. */}
        {report.data && (
          <div key={`${company.id} ${month} ${JSON.stringify(view)}`} className="space-y-4">
            {data.canEdit && <PublicationBar companyId={company.id} companyName={shortCompanyName(company.nameHe)} report={report.data} />}
            <RevenueCheckCard month={month} check={report.data.revenueCheck} />
            <ReportTable companyId={company.id} report={report.data} canEdit={data.canEdit} outsideChecks={report.data.outsideChecks} />
          </div>
        )}
      </QueryBoundary>
    </div>
  );
}

function PnlScreen() {
  const companies = usePnlCompanies();
  const params = useSearchParams();
  const pathname = usePathname();
  if (companies.isPending) return <LoadingBlock label={pnlCopy.loading} />;
  if (companies.isError) return <ErrorNotice message={companies.error.message} onRefresh={() => companies.refetch()} actionLabel={pnlCopy.retry} />;
  if (companies.data.companies.length === 0) return <EmptyBlock title={pnlCopy.noCompanies} />;
  const company = companies.data.companies.find((c) => c.id === params.get("company"));
  if (!company) {
    const hrefOf = (id: string) => `${pathname}?${new URLSearchParams({ ...Object.fromEntries(params), company: id }).toString()}`;
    return <CompanyChooser companies={companies.data.companies} hrefOf={hrefOf} />;
  }
  return <ReportScreen data={companies.data} company={company} />;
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
