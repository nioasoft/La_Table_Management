"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { pnlCopy } from "@/lib/pnl/copy";
import { addMonths, monthLabel } from "@/lib/pnl/months";

/** Two years back: what a refresh of the current year brings. */
const MONTHS_BACK = 23;

interface MonthPickerProps {
  month: string;
  /** The last full month; the running month is the newest one offered. */
  defaultMonth: string;
  onMonth: (month: string) => void;
}

export function MonthPicker({ month, defaultMonth, onMonth }: MonthPickerProps) {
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
