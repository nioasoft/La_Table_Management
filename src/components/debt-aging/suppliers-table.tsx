"use client";

import { Eye, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { debtCopy, formatIsraeliDate, formatShekels, shortCompanyName } from "@/lib/debt-aging/copy";
import { filterPlans } from "@/lib/debt-aging/filter";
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

/** Header cells below: supplier … pause. The "no match" row spans them all. */
const COLUMN_COUNT = 10;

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

interface SearchBoxProps {
  value: string;
  onChange: (value: string) => void;
  shown: number;
  total: number;
}

function SearchBox({ value, onChange, shown, total }: SearchBoxProps) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <div className="relative w-full max-w-sm">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="text"
          aria-label={debtCopy.searchLabel}
          placeholder={debtCopy.searchPlaceholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="ps-9 pe-9"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={debtCopy.searchClear}
            className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {value.trim() && <p className="text-sm text-muted-foreground">{debtCopy.searchCount(shown, total)}</p>}
    </div>
  );
}

/** Every owing supplier, largest debt first, with what today's run does for it. */
export function SuppliersTable({ plans }: { plans: SupplierPlan[] }) {
  const patch = usePatchDebtSupplier();
  const [previewing, setPreviewing] = useState<{ id: string; name: string } | null>(null);
  const [query, setQuery] = useState("");
  const visible = useMemo(() => filterPlans(plans, query), [plans, query]);
  const cols = debtCopy.columns;
  return (
    <div className="overflow-x-auto">
      <SearchBox value={query} onChange={setQuery} shown={visible.length} total={plans.length} />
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
          {visible.length === 0 && (
            <TableRow>
              <TableCell colSpan={COLUMN_COUNT} className="py-8 text-center text-muted-foreground">
                {debtCopy.searchEmpty}
              </TableCell>
            </TableRow>
          )}
          {visible.map((plan) => (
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
