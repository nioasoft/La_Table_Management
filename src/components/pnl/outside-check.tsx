"use client";

import { toast } from "sonner";

import { pnlCopy } from "@/lib/pnl/copy";
import { monthLabel } from "@/lib/pnl/months";
import { cn } from "@/lib/utils";
import { useSaveOutsideCheck } from "@/queries/pnl";
import type { OutsideCheckSection } from "@/schemas/pnl";

import { ABOVE_TARGET_STYLE } from "./cell-mark";

interface OutsideCheckProps {
  companyId: string;
  sectionId: OutsideCheckSection;
  month: string;
  checked: boolean;
}

/** Reut's reminder to check a section in outside software: red until she ticks it, and it stays after. */
export function OutsideCheck({ companyId, sectionId, month, checked }: OutsideCheckProps) {
  const save = useSaveOutsideCheck(companyId);
  // While saving, what she clicked; after it, what the server says.
  const shown = save.isPending ? save.variables.checked : checked;
  return (
    <label
      className={cn(
        "mx-3 mb-2 ms-9 flex w-fit cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs font-normal",
        shown ? "text-muted-foreground" : ABOVE_TARGET_STYLE
      )}
    >
      <input
        type="checkbox"
        className="size-4 cursor-pointer accent-primary"
        checked={shown}
        disabled={save.isPending}
        aria-label={`${pnlCopy.checkElsewhere}, ${monthLabel(month)}`}
        onChange={(e) => save.mutate({ sectionId, month, checked: e.target.checked }, { onError: (err) => toast.error(err.message) })}
      />
      {shown ? pnlCopy.checkedElsewhere : pnlCopy.checkElsewhere}
    </label>
  );
}
