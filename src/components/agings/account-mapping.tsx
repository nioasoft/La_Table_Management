"use client";

import { toast } from "sonner";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { agingCopy } from "@/lib/agings/copy";
import type { MappedAccount } from "@/lib/agings/intercompany";
import { formatShekels, shortCompanyName } from "@/lib/debt-aging/copy";
import { usePatchAgingAccount, type AgingCompanyDto } from "@/queries/agings";

const t = agingCopy.intercompany;

interface AccountMappingProps {
  accounts: readonly MappedAccount[];
  companies: readonly AgingCompanyDto[];
}

/** Which company each intercompany account stands for. Accounts with none come first. */
export function AccountMapping({ accounts, companies }: AccountMappingProps) {
  const patch = usePatchAgingAccount("intercompany");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t.mapTitle}</CardTitle>
        <CardDescription>{t.mapNote}</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              {[t.account, t.inCompany, t.balance, t.counter].map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts.map((a) => (
              <TableRow key={`${a.companyId}|${a.accountKey}`}>
                <TableCell className="font-medium">{a.accountName}</TableCell>
                <TableCell>{shortCompanyName(a.companyName)}</TableCell>
                <TableCell className="tabular-nums">
                  {agingCopy.balanceText(a.openAmount, formatShekels(Math.abs(a.openAmount)))}
                </TableCell>
                <TableCell>
                  <Select
                    dir="rtl"
                    value={a.counterCompanyId ?? ""}
                    disabled={patch.isPending}
                    onValueChange={(counterCompanyId) =>
                      patch.mutate(
                        { companyId: a.companyId, accountKey: a.accountKey, counterCompanyId },
                        { onError: (err) => toast.error(err.message || agingCopy.updateFailed) }
                      )
                    }
                  >
                    <SelectTrigger className="w-56" aria-label={`${t.counter}: ${a.accountName}`}>
                      <SelectValue placeholder={t.choose} />
                    </SelectTrigger>
                    <SelectContent>
                      {companies
                        .filter((c) => c.companyId !== a.companyId)
                        .map((c) => (
                          <SelectItem key={c.companyId} value={c.companyId}>
                            {shortCompanyName(c.nameHe)}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  {a.guessed && a.counterCompanyId && <p className="mt-1 text-xs text-muted-foreground">{t.guessed}</p>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
