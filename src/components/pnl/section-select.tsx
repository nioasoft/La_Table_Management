"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { SectionInfo } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import { cn } from "@/lib/utils";

/** Radix Select has no empty value; this one stands for "the sort code's section". */
const INHERIT = "__inherit__";

interface SectionSelectProps {
  sections: readonly SectionInfo[];
  value: string | null;
  label: string;
  disabled: boolean;
  /** Adds a first option that clears the choice. */
  inheritLabel?: string;
  onChange: (sectionId: string | null) => void;
}

export function SectionSelect({ sections, value, label, disabled, inheritLabel, onChange }: SectionSelectProps) {
  const missing = value === null && inheritLabel === undefined;
  return (
    <Select
      dir="rtl"
      value={value ?? (inheritLabel ? INHERIT : "")}
      disabled={disabled}
      onValueChange={(v) => onChange(v === INHERIT ? null : v)}
    >
      <SelectTrigger aria-label={label} className={cn("w-72", missing && "border-destructive", value === null && "text-muted-foreground")}>
        <SelectValue placeholder={pnlCopy.chooseSection} />
      </SelectTrigger>
      <SelectContent>
        {inheritLabel && <SelectItem value={INHERIT}>{inheritLabel}</SelectItem>}
        {sections.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            {s.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
