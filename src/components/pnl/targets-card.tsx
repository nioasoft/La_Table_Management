"use client";

import { useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PnlSettings } from "@/data-access/pnl";
import { pnlCopy } from "@/lib/pnl/copy";
import type { PnlSettingsPatch } from "@/schemas/pnl";

interface TargetsCardProps {
  settings: PnlSettings;
  onSave: (patch: PnlSettingsPatch) => void;
}

const asPercent = (target: number | null | undefined): string => (target == null ? "" : String(Math.round(target * 1000) / 10));

/** Saves on Enter or when leaving the field, only if the number changed. Empty = no target. */
function TargetInput({ id, saved, onSave }: { id: string; saved: string; onSave: (maxShare: number | null) => void }) {
  const [value, setValue] = useState(saved);
  const percent = Number(value);
  const isValid = value === "" || (percent > 0 && percent <= 100);
  return (
    <>
      <Input
        id={id}
        dir="ltr"
        type="number"
        inputMode="decimal"
        min={0.1}
        max={100}
        step={0.1}
        value={value}
        aria-invalid={!isValid}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setValue(saved);
        }}
        onBlur={() => isValid && value !== saved && onSave(value === "" ? null : Math.round(percent * 10) / 1000)}
        className="w-24"
      />
      {!isValid && <p className="text-xs text-destructive">{pnlCopy.badTarget}</p>}
    </>
  );
}

/** The most each expense section should take of the revenue. The report marks a section above it. */
export function TargetsCard({ settings, onSave }: TargetsCardProps) {
  const sections = settings.sections.filter((s) => s.kind === "cost" || s.kind === "expense");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{pnlCopy.targetsTitle}</CardTitle>
        <CardDescription>{pnlCopy.targetsHint}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-x-8 gap-y-4">
        {sections.map(({ id, name, target }) => (
          <div key={id} className="space-y-1.5">
            <Label htmlFor={`target-${id}`}>{name}, %</Label>
            <TargetInput key={target ?? ""} id={`target-${id}`} saved={asPercent(target)} onSave={(maxShare) => onSave({ sectionId: id, maxShare })} />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
