"use client";

import { Columns3, Download, Loader2, RefreshCw, Settings } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { shortCompanyName } from "@/lib/debt-aging/copy";
import { pnlCopy } from "@/lib/pnl/copy";
import type { ReportView } from "@/lib/pnl/months";
import { exportUrl, viewParams, type PnlCompanyDto } from "@/queries/pnl";

import { ColumnPicker } from "./column-picker";
import { MonthPicker } from "./month-picker";

interface ReportToolbarProps {
  companies: readonly PnlCompanyDto[];
  company: PnlCompanyDto;
  month: string;
  /** The last full month; the running month is the newest one offered. */
  defaultMonth: string;
  view: ReportView;
  canEdit: boolean;
  progress: string | null;
  hasData: boolean;
  onCompany: (id: string) => void;
  onMonth: (month: string) => void;
  onView: (view: ReportView) => void;
  onRefresh: () => void;
  onRefreshAll: () => void;
}

function ReportActions(props: ReportToolbarProps) {
  const { company, month, view, canEdit, progress, hasData } = props;
  return (
    <div className="ms-auto flex flex-wrap items-center gap-2">
      {canEdit && (
        <Button variant="ghost" asChild>
          <Link href={`/admin/pnl/overview?month=${month}`}>
            <Columns3 aria-hidden="true" />
            {pnlCopy.overviewTitle}
          </Link>
        </Button>
      )}
      {canEdit && (
        <Button variant="ghost" asChild>
          {/* The month and view come back with "back to report". */}
          <Link href={`/admin/pnl/settings/${company.id}?${new URLSearchParams({ month, ...viewParams(view) }).toString()}`}>
            <Settings aria-hidden="true" />
            {pnlCopy.settings}
          </Link>
        </Button>
      )}
      {hasData && (
        <Button variant="outline" asChild>
          <a href={exportUrl(company.id, month)} download>
            <Download aria-hidden="true" />
            {pnlCopy.export}
          </a>
        </Button>
      )}
      {canEdit && (
        <>
          <Button variant="outline" onClick={props.onRefresh} disabled={progress !== null}>
            {pnlCopy.refresh}
          </Button>
          <Button onClick={props.onRefreshAll} disabled={progress !== null}>
            {progress ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
            <span role="status">{progress ?? pnlCopy.refreshAll}</span>
          </Button>
        </>
      )}
    </div>
  );
}

/** Which company, which month, how many columns, and what can be done with the report. */
export function ReportToolbar(props: ReportToolbarProps) {
  const { companies, company, view } = props;
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="pnl-company">{pnlCopy.company}</Label>
        <Select dir="rtl" value={company.id} onValueChange={props.onCompany}>
          <SelectTrigger id="pnl-company" className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {companies.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {shortCompanyName(c.nameHe)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <MonthPicker month={props.month} defaultMonth={props.defaultMonth} onMonth={props.onMonth} />
      <ColumnPicker view={view} onView={props.onView} />
      <ReportActions {...props} />
    </div>
  );
}
