"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PnlSettings } from "@/data-access/pnl";
import { pnlCopy } from "@/lib/pnl/copy";
import type { PnlSettingsPatch } from "@/schemas/pnl";

import { SectionSelect } from "./section-select";

const NAMES_SHOWN = 5;

interface SortCodesCardProps {
  settings: PnlSettings;
  saving: boolean;
  onSave: (patch: PnlSettingsPatch) => void;
}

/** Which section each sort code goes to, with a few of its accounts as a reminder of what the code holds. */
export function SortCodesCard({ settings, saving, onSave }: SortCodesCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{pnlCopy.codesTitle}</CardTitle>
        <CardDescription>{pnlCopy.codesHint}</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-24">{pnlCopy.codeColumn}</TableHead>
              <TableHead>{pnlCopy.codeAccountsColumn}</TableHead>
              <TableHead>{pnlCopy.sectionColumn}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {settings.sortCodes.map(({ sortCode, sectionId }) => {
              const names = settings.accounts.filter((a) => a.sortCode === sortCode).map((a) => a.displayName ?? a.name);
              return (
                <TableRow key={sortCode}>
                  <TableCell className="font-medium tabular-nums">{sortCode}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {names.slice(0, NAMES_SHOWN).join(", ")}
                    {names.length > NAMES_SHOWN && ` ${pnlCopy.moreAccounts(names.length - NAMES_SHOWN)}`}
                  </TableCell>
                  <TableCell>
                    <SectionSelect
                      sections={settings.sections}
                      value={sectionId}
                      label={`${pnlCopy.sectionColumn} ${sortCode}`}
                      disabled={saving}
                      onChange={(id) => id && onSave({ sortCode, sectionId: id })}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
