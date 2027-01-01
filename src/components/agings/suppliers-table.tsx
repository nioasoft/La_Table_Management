"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { agingCopy } from "@/lib/agings/copy";
import { isReportable, type SupplierRow, type SupplierStatus } from "@/lib/agings/suppliers";
import { formatIsraeliDate, formatShekels, shortCompanyName } from "@/lib/debt-aging/copy";

import { matchesSearch, SearchBox } from "./search-box";

const t = agingCopy.suppliers;

const STATUS_VARIANT: Record<SupplierStatus, "warning" | "destructive" | "outline"> = {
  paid_no_invoice: "destructive",
  late: "destructive",
  check_matching: "warning",
  current: "outline",
};

interface SuppliersTableProps {
  rows: readonly SupplierRow[];
  companyNames: ReadonlyMap<string, string>;
}

/** What needs handling first; the rest is one tick away. */
export function SupplierBalancesTable({ rows, companyNames }: SuppliersTableProps) {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const inScope = showAll ? rows : rows.filter((r) => isReportable(r));
  const visible = inScope.filter((r) => matchesSearch(query, r.accountName, r.accountKey, companyNames.get(r.companyId) ?? null));
  const c = t.columns;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchBox value={query} onChange={setQuery} shown={visible.length} total={inScope.length} />
        <div className="flex items-center gap-2">
          <Checkbox id="suppliers-all" checked={showAll} onCheckedChange={(v) => setShowAll(v === true)} />
          <Label htmlFor="suppliers-all">{t.showAll}</Label>
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">{query.trim() ? agingCopy.searchEmpty : t.nothingToReport}</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {[c.name, c.company, c.status, c.reported, c.balance, c.oldest].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((r) => (
                <TableRow key={`${r.companyId}|${r.accountKey}`}>
                  <TableCell className="font-medium">{r.accountName}</TableCell>
                  <TableCell>{shortCompanyName(companyNames.get(r.companyId) ?? "")}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[r.status]}>{t.status[r.status]}</Badge>
                    <p className="mt-1 max-w-xs whitespace-normal text-xs text-muted-foreground">{t.statusHint[r.status]}</p>
                  </TableCell>
                  <TableCell className="font-medium tabular-nums">
                    {isReportable(r) ? formatShekels(r.reportedAmount) : "—"}
                  </TableCell>
                  <TableCell className="tabular-nums">{t.balance(r.openAmount, formatShekels(Math.abs(r.openAmount)))}</TableCell>
                  <TableCell>{formatIsraeliDate(r.oldestOpenDate)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
