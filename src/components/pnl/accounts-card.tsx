"use client";

import { useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PnlSettings } from "@/data-access/pnl";
import { pnlCopy } from "@/lib/pnl/copy";
import type { PnlSettingsPatch } from "@/schemas/pnl";

import { SectionSelect } from "./section-select";

type Account = PnlSettings["accounts"][number];

interface AccountsCardProps {
  settings: PnlSettings;
  saving: boolean;
  onSave: (patch: PnlSettingsPatch) => void;
}

interface DisplayNameInputProps {
  account: Account;
  onSave: (displayName: string) => void;
}

/** Saves on Enter or when leaving the field, only if the name changed. */
function DisplayNameInput({ account, onSave }: DisplayNameInputProps) {
  const saved = account.displayName ?? "";
  const [value, setValue] = useState(saved);
  return (
    <Input
      dir="auto"
      value={value}
      maxLength={80}
      placeholder={account.name}
      aria-label={`${pnlCopy.displayNameColumn}: ${account.name}`}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setValue(saved);
      }}
      onBlur={() => value.trim() !== saved && onSave(value)}
      className="w-56"
    />
  );
}

/** Each account's name in the report and, when its sort code's section is wrong for it, a section of its own. */
export function AccountsCard({ settings, saving, onSave }: AccountsCardProps) {
  const [search, setSearch] = useState("");
  const sectionName = new Map(settings.sections.map((s) => [s.id, s.name]));
  const sectionOfCode = new Map(settings.sortCodes.map((c) => [c.sortCode, c.sectionId]));
  const codeSection = (account: Account): string =>
    sectionName.get((account.sortCode !== null && sectionOfCode.get(account.sortCode)) || "") ?? pnlCopy.noSection;

  const needle = search.trim();
  const shown = settings.accounts.filter((a) =>
    [a.name, a.displayName, a.accountKey, String(a.sortCode ?? "")].some((text) => text?.includes(needle))
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{pnlCopy.accountsTitle}</CardTitle>
        <CardDescription>{pnlCopy.accountsHint}</CardDescription>
        <Input
          dir="rtl"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={pnlCopy.searchAccounts}
          aria-label={pnlCopy.searchAccounts}
          className="mt-2 max-w-xs"
        />
      </CardHeader>
      <CardContent>
        {shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{pnlCopy.searchEmpty}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{pnlCopy.accountColumn}</TableHead>
                <TableHead>{pnlCopy.codeColumn}</TableHead>
                <TableHead>{pnlCopy.displayNameColumn}</TableHead>
                <TableHead>{pnlCopy.ownSectionColumn}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((account) => {
                const { accountKey, displayName, sectionId } = account;
                return (
                  <TableRow key={accountKey}>
                    <TableCell className="font-medium">
                      <bdi>{account.name}</bdi>
                    </TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">{account.sortCode ?? pnlCopy.unknownCode}</TableCell>
                    <TableCell>
                      <DisplayNameInput
                        key={displayName ?? ""}
                        account={account}
                        onSave={(name) => onSave({ accountKey, displayName: name, sectionId })}
                      />
                    </TableCell>
                    <TableCell>
                      <SectionSelect
                        sections={settings.sections}
                        value={sectionId}
                        label={`${pnlCopy.ownSectionColumn}: ${account.name}`}
                        disabled={saving}
                        inheritLabel={pnlCopy.byCode(codeSection(account))}
                        onChange={(id) => onSave({ accountKey, displayName, sectionId: id })}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
