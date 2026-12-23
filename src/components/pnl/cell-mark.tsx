import type { AccountCell } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import { cn } from "@/lib/utils";

type Mark = NonNullable<AccountCell["mark"]>;

export const MARK_STYLE: Record<Mark, string> = {
  missing: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  jump: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  problem: "bg-red-600 text-white dark:bg-red-700",
  manual: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  checked: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

/** A section's share above its target: as loud as a missing expense. */
export const ABOVE_TARGET_STYLE = MARK_STYLE.missing;

const MARKS: readonly Mark[] = ["missing", "jump", "problem", "manual", "checked"];

/** A viewer is not told what Reut already checked. */
export const VIEWER_MARKS: readonly Mark[] = MARKS.filter((m) => m !== "checked");

export function MarkTag({ mark, className }: { mark: Mark; className?: string }) {
  return (
    <span title={pnlCopy.markHints[mark]} className={cn("rounded px-1.5 py-0.5 text-xs font-medium", MARK_STYLE[mark], className)}>
      {pnlCopy.marks[mark]}
    </span>
  );
}

export function MarkLegend({ marks = MARKS }: { marks?: readonly Mark[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {marks.map((mark) => (
        <li key={mark} className="flex items-center gap-1.5">
          <MarkTag mark={mark} />
          {pnlCopy.markHints[mark]}
        </li>
      ))}
    </ul>
  );
}
