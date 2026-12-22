"use client";

import Link from "next/link";

import { pnlCopy } from "@/lib/pnl/copy";
import type { PnlCompanyDto } from "@/queries/pnl";

/** Names listed before "ועוד N". */
const NAMES_SHOWN = 4;

const formatRefreshedAt = (iso: string): string =>
  new Date(iso).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" });

function listNames(names: readonly string[]): string {
  const rest = names.length - NAMES_SHOWN;
  return names.slice(0, NAMES_SHOWN).join(", ") + (rest > 0 ? ` ${pnlCopy.moreAccounts(rest)}` : "");
}

interface SummaryLine {
  label: string;
  text: string;
}

/** What the last refresh changed. */
function summaryLines({ summary }: PnlCompanyDto): SummaryLine[] {
  if (!summary) return [];
  const { newAccounts, movedAccounts } = summary;
  return [
    { label: pnlCopy.summary.newAccounts, text: listNames(newAccounts.map((a) => a.name)) },
    { label: pnlCopy.summary.movedAccounts, text: listNames(movedAccounts.map((a) => pnlCopy.summary.moved(a.name, a.from, a.to))) },
  ].filter((line) => line.text !== "");
}

/** When the company's numbers were last read, what that refresh changed, and what went wrong since. */
export function RefreshStatus({ company, canEdit }: { company: PnlCompanyDto; canEdit: boolean }) {
  const unmapped = company.summary?.unmappedSortCodes ?? [];
  return (
    <div className="space-y-2 text-sm">
      <p className="text-muted-foreground">
        {company.refreshedAt ? `${pnlCopy.lastRefresh}: ${formatRefreshedAt(company.refreshedAt)}` : pnlCopy.neverRefreshed}
      </p>
      {company.refreshError && (
        <p role="alert" className="rounded-md bg-destructive/5 px-3 py-2 text-destructive">
          {pnlCopy.lastRefreshFailed}. {company.refreshError}
        </p>
      )}
      {unmapped.length > 0 && (
        <p className="rounded-md bg-destructive/5 px-3 py-2 text-destructive">
          {pnlCopy.summary.unmapped}: <bdi>{unmapped.join(", ")}</bdi>.{" "}
          {canEdit && (
            <Link href={`/admin/pnl/settings/${company.id}`} className="font-medium underline underline-offset-4">
              {pnlCopy.summary.fix}
            </Link>
          )}
        </p>
      )}
      {summaryLines(company).map((line) => (
        <p key={line.label} className="text-muted-foreground">
          {line.label}: {line.text}
        </p>
      ))}
    </div>
  );
}
