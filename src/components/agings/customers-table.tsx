"use client";

import { Eye, Pencil } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { agingCopy } from "@/lib/agings/copy";
import type { CustomerPlan, CustomerStatus } from "@/lib/agings/customers";
import { formatIsraeliDate, formatShekels, shortCompanyName } from "@/lib/debt-aging/copy";

import { CustomerSettingsDialog } from "./customer-settings-dialog";
import { EmailPreviewDialog } from "./email-preview-dialog";
import { matchesSearch, SearchBox } from "./search-box";

const t = agingCopy.customers;

const STATUS_VARIANT: Record<CustomerStatus, "warning" | "info" | "secondary" | "destructive" | "outline"> = {
  send: "destructive",
  handed_over: "destructive",
  dry_run: "warning",
  stale: "warning",
  no_email: "warning",
  paused: "secondary",
  not_due: "outline",
  already_sent: "info",
  not_workday: "info",
};

interface CustomerRowProps {
  plan: CustomerPlan;
  onEdit: () => void;
  onPreview: () => void;
}

function CustomerRow({ plan, onEdit, onPreview }: CustomerRowProps) {
  return (
    <TableRow>
      <TableCell className="font-medium">
        {plan.name}
        {!plan.clientId && <p className="text-xs font-normal text-muted-foreground">{t.noCard}</p>}
        <ul className="mt-1 text-xs font-normal text-muted-foreground">
          {plan.lines.map((l) => (
            <li key={`${l.companyId}|${l.accountKey}`} title={l.companyName}>
              {shortCompanyName(l.companyName)}
              {plan.lines.length > 1 && `: ${formatShekels(l.openAmount)}`}
            </li>
          ))}
        </ul>
      </TableCell>
      <TableCell className="tabular-nums">{formatShekels(plan.totalOwed)}</TableCell>
      <TableCell>{formatIsraeliDate(plan.oldestOpenDate)}</TableCell>
      <TableCell>
        {formatIsraeliDate(plan.dueDate)}
        <p className="text-xs text-muted-foreground" title={plan.unreadTerms ? t.unreadTerms(plan.unreadTerms) : undefined}>
          {t.terms(plan.termsDays)}
          {plan.unreadTerms && " *"}
        </p>
      </TableCell>
      <TableCell>
        <Badge variant={STATUS_VARIANT[plan.status]}>{t.status[plan.status]}</Badge>
      </TableCell>
      <TableCell>
        {plan.remindersSent}
        {plan.lastSentOn && <p className="text-xs text-muted-foreground">{formatIsraeliDate(plan.lastSentOn)}</p>}
      </TableCell>
      <TableCell>{formatIsraeliDate(plan.nextDate)}</TableCell>
      <TableCell className="text-xs">
        {plan.email ? <bdi dir="ltr">{plan.email}</bdi> : <span className="text-destructive">{t.noEmail}</span>}
      </TableCell>
      <TableCell>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={onEdit}>
            <Pencil className="size-4" aria-hidden />
            {t.edit}
          </Button>
          <Button size="sm" variant="outline" onClick={onPreview}>
            <Eye className="size-4" aria-hidden />
            {agingCopy.preview}
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

interface CustomersTableProps {
  plans: readonly CustomerPlan[];
  clients: ReadonlyArray<{ id: string; name: string }>;
}

/** Every owing customer, largest debt first, with what today's run does for it. */
export function CustomersTable({ plans, clients }: CustomersTableProps) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<CustomerPlan | null>(null);
  const [previewing, setPreviewing] = useState<{ id: string; title: string } | null>(null);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const missing = plans.filter((p) => !p.email);
  const filtering = onlyMissing && missing.length > 0;
  const inScope = filtering ? missing : plans;
  const visible = inScope.filter((p) => matchesSearch(query, p.name, p.email, ...p.lines.map((l) => l.companyName)));
  const c = t.columns;
  return (
    <div className="space-y-4">
      {missing.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30"
        >
          <p>{t.missingEmail(missing.length)}</p>
          <div className="flex items-center gap-2">
            <Checkbox id="customers-missing" checked={onlyMissing} onCheckedChange={(v) => setOnlyMissing(v === true)} />
            <Label htmlFor="customers-missing">{t.onlyMissingEmail}</Label>
          </div>
        </div>
      )}
      <SearchBox value={query} onChange={setQuery} shown={visible.length} total={inScope.length} />
      {visible.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">{agingCopy.searchEmpty}</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {[c.name, c.amount, c.oldest, c.due, c.status, c.sent, c.next, c.email, c.actions].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((plan) => (
                <CustomerRow
                  key={plan.partyKey}
                  plan={plan}
                  onEdit={() => setEditing(plan)}
                  onPreview={() => setPreviewing({ id: plan.partyKey, title: plan.name })}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <CustomerSettingsDialog plan={editing} clients={clients} onClose={() => setEditing(null)} />
      <EmailPreviewDialog kind="customers" target={previewing} onClose={() => setPreviewing(null)} />
    </div>
  );
}
