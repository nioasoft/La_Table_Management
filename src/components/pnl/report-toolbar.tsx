"use client";

import { ChevronLeft, ChevronRight, Download, Loader2, RefreshCw, Settings } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { shortCompanyName } from "@/lib/debt-aging/copy";
import { pnlCopy } from "@/lib/pnl/copy";
import { addMonths, monthLabel, type ReportView } from "@/lib/pnl/months";
import { exportUrl, type PnlCompanyDto } from "@/queries/pnl";

/** Two years back: what a refresh of the current year brings. */
const MONTHS_BACK = 23;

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

function MonthPicker({ month, defaultMonth, onMonth }: Pick<ReportToolbarProps, "month" | "defaultMonth" | "onMonth">) {
  const newest = addMonths(defaultMonth, 1);
  const recent = Array.from({ length: MONTHS_BACK + 1 }, (_, i) => addMonths(newest, -i));
  const months = recent.includes(month) ? recent : [...recent, month];
  return (
    <div className="space-y-1.5">
      <Label htmlFor="pnl-month">{pnlCopy.month}</Label>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon" aria-label={pnlCopy.previousMonth} onClick={() => onMonth(addMonths(month, -1))}>
          <ChevronRight aria-hidden="true" />
        </Button>
        <Select dir="rtl" value={month} onValueChange={onMonth}>
          <SelectTrigger id="pnl-month" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {months.map((m) => (
              <SelectItem key={m} value={m}>
                {monthLabel(m)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="icon"
          aria-label={pnlCopy.nextMonth}
          disabled={month >= newest}
          onClick={() => onMonth(addMonths(month, 1))}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

function ReportActions(props: ReportToolbarProps) {
  const { company, month, view, canEdit, progress, hasData } = props;
  return (
    <div className="ms-auto flex flex-wrap items-center gap-2">
      {canEdit && (
        <Button variant="ghost" asChild>
          {/* The month and view come back with "back to report". */}
          <Link href={`/admin/pnl/settings/${company.id}?month=${month}&view=${view}`}>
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
          <Button variant="outline" onClick={props.onRefreshAll} disabled={progress !== null}>
            {pnlCopy.refreshAll}
          </Button>
          <Button onClick={props.onRefresh} disabled={progress !== null}>
            {progress ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
            <span role="status">{progress ?? pnlCopy.refresh}</span>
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
      <Tabs dir="rtl" value={view} onValueChange={(v) => props.onView(v === "year" ? "year" : "recent")}>
        <TabsList aria-label={pnlCopy.viewLabel}>
          <TabsTrigger value="recent">{pnlCopy.views.recent}</TabsTrigger>
          <TabsTrigger value="year">{pnlCopy.views.year}</TabsTrigger>
        </TabsList>
      </Tabs>
      <ReportActions {...props} />
    </div>
  );
}
