"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { pnlCopy } from "@/lib/pnl/copy";
import { MONTH_SPANS, type MonthSpan, type ReportView } from "@/lib/pnl/months";

interface ColumnPickerProps {
  view: ReportView;
  onView: (view: ReportView) => void;
}

/** How many months the report shows, and whether last year and the year so far stand beside them. */
export function ColumnPicker({ view, onView }: ColumnPickerProps) {
  const toggles = [
    { id: "pnl-last-year", label: pnlCopy.showLastYear, checked: view.lastYear, change: (on: boolean) => ({ lastYear: on }) },
    { id: "pnl-ytd", label: pnlCopy.showYtd, checked: view.ytd, change: (on: boolean) => ({ ytd: on }) },
  ];
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="pnl-span">{pnlCopy.spanLabel}</Label>
        <Select dir="rtl" value={view.span} onValueChange={(span) => onView({ ...view, span: span as MonthSpan })}>
          <SelectTrigger id="pnl-span" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MONTH_SPANS.map((span) => (
              <SelectItem key={span} value={span}>
                {pnlCopy.spans[span]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {toggles.map(({ id, label, checked, change }) => (
        <div key={id} className="flex h-9 items-center gap-2">
          <Checkbox id={id} checked={checked} onCheckedChange={(on) => onView({ ...view, ...change(on === true) })} />
          <Label htmlFor={id} className="cursor-pointer">
            {label}
          </Label>
        </div>
      ))}
    </div>
  );
}
