"use client";

import { useState } from "react";

import { EmptyBlock, QueryBoundary } from "@/components/hashavshevet/query-boundary";
import { ReportTable } from "@/components/pnl/report-table";
import { RotateGate } from "@/components/pnl/rotate-gate";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { shortCompanyName } from "@/lib/debt-aging/copy";
import { pnlCopy } from "@/lib/pnl/copy";
import { monthLabel } from "@/lib/pnl/months";
import { useViewerCompanies, useViewerReport, type ViewerCompaniesDto } from "@/queries/pnl";

interface PickerProps {
  id: string;
  label: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (value: string) => void;
}

function Picker({ id, label, value, options, onChange }: PickerProps) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select dir="rtl" value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ViewerReport({ companyId, month }: { companyId: string; month: string }) {
  const report = useViewerReport(companyId, month);
  return (
    <QueryBoundary
      isPending={report.isPending}
      isError={report.isError}
      isEmpty={false}
      onRetry={() => report.refetch()}
      loadingLabel={pnlCopy.loading}
      errorMessage={report.error?.message ?? pnlCopy.loadFailed}
      retryLabel={pnlCopy.retry}
      empty={null}
    >
      {report.data && <ReportTable companyId={companyId} report={report.data} canEdit={false} outsideChecks={[]} approvedMonth={month} />}
    </QueryBoundary>
  );
}

function ViewerScreen({ companies }: ViewerCompaniesDto) {
  const [companyId, setCompanyId] = useState(companies[0].id);
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  const company = companies.find((c) => c.id === companyId) ?? companies[0];
  // A month the other restaurant has no approval for falls back to its newest.
  const month = company.months.find((m) => m === chosenMonth) ?? company.months[0];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        {companies.length > 1 && (
          <Picker
            id="pnl-viewer-company"
            label={pnlCopy.company}
            value={company.id}
            options={companies.map((c) => ({ value: c.id, label: shortCompanyName(c.nameHe) }))}
            onChange={setCompanyId}
          />
        )}
        {month && (
          <Picker
            id="pnl-viewer-month"
            label={pnlCopy.month}
            value={month}
            options={company.months.map((m) => ({ value: m, label: monthLabel(m) }))}
            onChange={setChosenMonth}
          />
        )}
      </div>
      {companies.length === 1 && <h2 className="text-lg font-medium">{shortCompanyName(company.nameHe)}</h2>}
      {month ? (
        <RotateGate>
          <ViewerReport key={`${company.id} ${month}`} companyId={company.id} month={month} />
        </RotateGate>
      ) : (
        <EmptyBlock title={pnlCopy.viewerNoMonths} hint={pnlCopy.viewerNoMonthsHint} />
      )}
    </div>
  );
}

/** The approved P&L reports, for view-only users. The layout keeps them on this page. */
export default function ViewerPnlPage() {
  const companies = useViewerCompanies();
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <h1 className="text-2xl font-bold">{pnlCopy.pageTitle}</h1>
      <QueryBoundary
        isPending={companies.isPending}
        isError={companies.isError}
        isEmpty={companies.data?.companies.length === 0}
        onRetry={() => companies.refetch()}
        loadingLabel={pnlCopy.loading}
        errorMessage={companies.error?.message ?? pnlCopy.loadFailed}
        retryLabel={pnlCopy.retry}
        empty={<EmptyBlock title={pnlCopy.viewerNoCompanies} hint={pnlCopy.viewerNoCompaniesHint} />}
      >
        {companies.data && <ViewerScreen companies={companies.data.companies} />}
      </QueryBoundary>
    </div>
  );
}
