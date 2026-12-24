"use client";

import { Download } from "lucide-react";
import { useMemo, useState } from "react";

import { EmptyBlock, QueryBoundary } from "@/components/hashavshevet/query-boundary";
import { ColumnPicker } from "@/components/pnl/column-picker";
import { ReportTable } from "@/components/pnl/report-table";
import { useUprightPhone } from "@/components/pnl/use-upright-phone";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { shortCompanyName } from "@/lib/debt-aging/copy";
import { pnlCopy } from "@/lib/pnl/copy";
import { DEFAULT_VIEW, monthLabel, type ReportView } from "@/lib/pnl/months";
import { narrowReport } from "@/lib/pnl/publication";
import { useViewerCompanies, useViewerReport, viewerExportUrl, type ViewerCompaniesDto } from "@/queries/pnl";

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

/** All an upright phone has room for. */
const ONE_MONTH: ReportView = { span: "1", lastYear: false, ytd: false };

function ViewerReport({ companyId, month, view }: { companyId: string; month: string; view: ReportView }) {
  const report = useViewerReport(companyId, month);
  const shown = useMemo(() => report.data && narrowReport(report.data, view), [report.data, view]);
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
      {shown && <ReportTable companyId={companyId} report={shown} canEdit={false} outsideChecks={[]} approvedMonth={month} />}
    </QueryBoundary>
  );
}

function ViewerScreen({ companies }: ViewerCompaniesDto) {
  const [companyId, setCompanyId] = useState(companies[0].id);
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  const [view, setView] = useState<ReportView>(DEFAULT_VIEW);
  const isUpright = useUprightPhone();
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
        {month && !isUpright && <ColumnPicker view={view} onView={setView} />}
        {month && (
          // Reut wants it on a computer; on a phone the room goes to the numbers.
          <Button variant="outline" asChild className="pointer-coarse:hidden">
            <a href={viewerExportUrl(company.id, month)} download>
              <Download aria-hidden="true" />
              {pnlCopy.export}
            </a>
          </Button>
        )}
      </div>
      {companies.length === 1 && <h2 className="text-lg font-medium">{shortCompanyName(company.nameHe)}</h2>}
      {month ? (
        <>
          {isUpright && <p className="text-sm text-muted-foreground">{pnlCopy.rotateHint}</p>}
          <ViewerReport key={`${company.id} ${month}`} companyId={company.id} month={month} view={isUpright ? ONE_MONTH : view} />
        </>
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
