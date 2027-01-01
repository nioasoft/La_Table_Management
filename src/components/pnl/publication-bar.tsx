"use client";

import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatMoment } from "@/lib/pnl/format";
import { monthLabel } from "@/lib/pnl/months";
import { cn } from "@/lib/utils";
import { useSavePublication, type PnlReportDto } from "@/queries/pnl";

import { MARK_STYLE } from "./cell-mark";

interface PublicationBarProps {
  companyId: string;
  companyName: string;
  report: PnlReportDto;
}

/** What Reut may want to finish first. It warns and never blocks. */
function openEnds(report: PnlReportDto): string[] {
  const column = report.columns.findIndex((c) => c.key === report.month);
  const marks = report.sections.flatMap((s) => s.accounts.map((a) => a.cells[column].mark));
  const flags = marks.filter((m) => m === "missing" || m === "jump" || m === "offRent").length;
  return [
    ...(flags > 0 ? [pnlCopy.openFlags(flags)] : []),
    ...(report.sections.some((s) => s.kind === "unassigned") ? [pnlCopy.openUnassigned] : []),
    ...(report.revenueCheck?.isOff ? [pnlCopy.openRevenue] : []),
  ];
}

/** Whether the month is open to its view-only users, and the button that opens or closes it. */
export function PublicationBar({ companyId, companyName, report }: PublicationBarProps) {
  const [isAsking, setIsAsking] = useState(false);
  const save = useSavePublication(companyId);
  const { month, publication } = report;
  const change = (approved: boolean) =>
    save.mutateAsync({ month, approved }).then(
      () => {
        setIsAsking(false);
        toast.success(approved ? pnlCopy.approvedNow : pnlCopy.withdrawnNow);
      },
      (err: Error) => toast.error(err.message)
    );
  const warnings = openEnds(report);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <p>
        {publication ? pnlCopy.approvedAt(formatMoment(publication.publishedAt)) : pnlCopy.notApprovedYet(monthLabel(month))}
        {publication?.changed && <span className={cn("ms-2 rounded px-1.5 py-0.5 font-medium", MARK_STYLE.jump)}>{pnlCopy.changedSinceApproval}</span>}
      </p>
      {(!publication || publication.changed) && (
        <Button type="button" size="sm" disabled={save.isPending} onClick={() => setIsAsking(true)}>
          {publication ? pnlCopy.approveAgain : pnlCopy.approveMonth}
        </Button>
      )}
      {publication && (
        <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => change(false)}>
          {pnlCopy.withdrawMonth}
        </Button>
      )}
      <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-start">{pnlCopy.approveTitle(companyName, monthLabel(month))}</AlertDialogTitle>
            <AlertDialogDescription className="text-start">{pnlCopy.approveHint}</AlertDialogDescription>
          </AlertDialogHeader>
          {warnings.length > 0 && (
            <ul className={cn("space-y-1 rounded-md px-3 py-2 text-sm", MARK_STYLE.jump)}>
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={save.isPending}>{pnlCopy.cancel}</AlertDialogCancel>
            {/* A plain button: the dialog closes when the approval is saved, not on the click. */}
            <Button type="button" disabled={save.isPending} onClick={() => change(true)}>
              {save.isPending ? pnlCopy.approving : pnlCopy.approveMonth}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
