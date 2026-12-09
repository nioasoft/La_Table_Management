"use client";

import { Eye } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { debtCopy, formatIsraeliDate, formatShekels, shortCompanyName } from "@/lib/debt-aging/copy";
import type { PlanStatus, SupplierPlan } from "@/lib/debt-aging/reminders";
import { usePatchDebtSupplier } from "@/queries/debt-aging";

import { ReminderPreviewDialog } from "./reminder-preview-dialog";

type BadgeVariant = "success" | "warning" | "info" | "secondary" | "destructive" | "outline";

const STATUS_VARIANT: Record<PlanStatus, BadgeVariant> = {
  send: "destructive",
  dry_run: "warning",
  stale: "warning",
  no_email: "warning",
  paused: "secondary",
  not_due: "outline",
  already_sent: "info",
  not_workday: "info",
};

interface PlanRowProps {
  plan: SupplierPlan;
  saving: boolean;
  onPause: (paused: boolean) => void;
  onPreview: () => void;
}

function PlanRow({ plan, saving, onPause, onPreview }: PlanRowProps) {
  const paused = plan.status === "paused";
  return (
    <TableRow>
      <TableCell className="font-medium">
        {plan.supplierName}
        {plan.lines.length > 1 && (
          <ul className="mt-1 text-xs text-muted-foreground">
            {plan.lines.map((l) => (
              <li key={l.companyId} title={l.companyName}>
                {shortCompanyName(l.companyName)}: {formatShekels(l.openAmount)}
              </li>
            ))}
          </ul>
        )}
      </TableCell>
      <TableCell className="tabular-nums">{formatShekels(plan.totalOwed)}</TableCell>
      <TableCell>{formatIsraeliDate(plan.oldestOpenDate)}</TableCell>
      <TableCell>
        {formatIsraeliDate(plan.dueDate)}
        {plan.paymentDay !== null && (
          <p className="text-xs text-muted-foreground">{debtCopy.paymentDay(plan.paymentDay)}</p>
        )}
      </TableCell>
      <TableCell>
        <Badge variant={STATUS_VARIANT[plan.status]}>{debtCopy.status[plan.status]}</Badge>
      </TableCell>
      <TableCell>{formatIsraeliDate(plan.lastSentOn)}</TableCell>
      <TableCell>{formatIsraeliDate(plan.nextDate)}</TableCell>
      <TableCell className="text-xs" dir="ltr">
        {plan.email ?? <span className="text-destructive">{debtCopy.noEmail}</span>}
      </TableCell>
      <TableCell>
        <Button size="sm" variant="outline" onClick={onPreview}>
          <Eye className="size-4" aria-hidden />
          {debtCopy.preview}
        </Button>
      </TableCell>
      <TableCell>
        <Button size="sm" variant="outline" disabled={saving} onClick={() => onPause(!paused)}>
          {paused ? debtCopy.resume : debtCopy.pause}
        </Button>
      </TableCell>
    </TableRow>
  );
}

/** Every owing supplier, largest debt first, with what today's run does for it. */
export function SuppliersTable({ plans }: { plans: SupplierPlan[] }) {
  const patch = usePatchDebtSupplier();
  const [previewing, setPreviewing] = useState<{ id: string; name: string } | null>(null);
  const cols = debtCopy.columns;
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{cols.supplier}</TableHead>
            <TableHead>{cols.amount}</TableHead>
            <TableHead>{cols.oldest}</TableHead>
            <TableHead>{cols.due}</TableHead>
            <TableHead>{cols.status}</TableHead>
            <TableHead>{cols.lastSent}</TableHead>
            <TableHead>{cols.next}</TableHead>
            <TableHead>{cols.email}</TableHead>
            <TableHead>{cols.preview}</TableHead>
            <TableHead>{cols.pause}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {plans.map((plan) => (
            <PlanRow
              key={plan.supplierId}
              plan={plan}
              saving={patch.isPending}
              onPause={(paused) =>
                patch.mutate(
                  { id: plan.supplierId, paused },
                  { onError: (err) => toast.error(err.message || debtCopy.updateFailed) }
                )
              }
              onPreview={() => setPreviewing({ id: plan.supplierId, name: plan.supplierName })}
            />
          ))}
        </TableBody>
      </Table>
      <ReminderPreviewDialog supplier={previewing} onClose={() => setPreviewing(null)} />
    </div>
  );
}
