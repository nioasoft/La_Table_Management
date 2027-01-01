"use client";

import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { agingCopy } from "@/lib/agings/copy";
import type { CompanyPair, PairSide, PairStatus } from "@/lib/agings/intercompany";
import { formatShekels, shortCompanyName } from "@/lib/debt-aging/copy";

const t = agingCopy.intercompany;

const STATUS_VARIANT: Record<PairStatus, "success" | "warning" | "destructive" | "secondary"> = {
  mismatch: "destructive",
  overdue: "warning",
  ok: "success",
  unverified: "secondary",
};

function SideCell({ side }: { side: PairSide }) {
  return (
    <TableCell>
      <p className="font-medium">{shortCompanyName(side.companyName)}</p>
      <p className="text-sm tabular-nums text-muted-foreground">
        {t.booksSay}: {agingCopy.balanceText(side.balance, formatShekels(Math.abs(side.balance)))}
      </p>
    </TableCell>
  );
}

/** Each pair of companies once, with what each one's books say. */
export function PairsTable({ pairs }: { pairs: readonly CompanyPair[] }) {
  const c = t.columns;
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            {[c.first, c.second, c.difference, c.days, c.status].map((h) => (
              <TableHead key={h}>{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {pairs.map((p) => (
            <TableRow key={p.key}>
              <SideCell side={p.sides[0]} />
              <SideCell side={p.sides[1]} />
              <TableCell className="tabular-nums">{p.status === "unverified" ? "—" : formatShekels(Math.abs(p.difference))}</TableCell>
              <TableCell>{p.daysOpen}</TableCell>
              <TableCell>
                <Badge variant={STATUS_VARIANT[p.status]}>{t.status[p.status]}</Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
