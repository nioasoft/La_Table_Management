"use client";

import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { debtCopy, formatShekels, shortCompanyName } from "@/lib/debt-aging/copy";
import { usePatchDebtCompany, type CompanyOverviewDto } from "@/queries/debt-aging";

function formatSyncedAt(iso: string | null): string {
  if (!iso) return debtCopy.neverSynced;
  return new Date(iso).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" });
}

interface CompaniesStripProps {
  companies: CompanyOverviewDto[];
  isSuperUser: boolean;
}

/** One card per brand company: what it is owed, its last pull, and the reminders switch (super user only). */
export function CompaniesStrip({ companies, isSuperUser }: CompaniesStripProps) {
  const [confirming, setConfirming] = useState<CompanyOverviewDto | null>(null);
  const patch = usePatchDebtCompany();

  const save = (company: CompanyOverviewDto, remindersEnabled: boolean) =>
    patch.mutate(
      { id: company.id, remindersEnabled },
      { onError: (err) => toast.error(err.message || debtCopy.updateFailed) }
    );

  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        {companies.map((c) => (
          <Card key={c.id}>
            <CardContent className="space-y-2 pt-6">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold" title={c.nameHe}>
                  {shortCompanyName(c.nameHe)}
                </p>
                <div className="flex items-center gap-2 text-sm">
                  <span className={c.remindersEnabled ? "text-green-700 dark:text-green-400" : "text-muted-foreground"}>
                    {c.remindersEnabled ? debtCopy.remindersOn : debtCopy.remindersOff}
                  </span>
                  <Switch
                    dir="ltr"
                    checked={c.remindersEnabled}
                    disabled={!isSuperUser || patch.isPending}
                    onCheckedChange={(on) => (on ? setConfirming(c) : save(c, false))}
                    aria-label={`${debtCopy.remindersOn}: ${c.nameHe}`}
                  />
                </div>
              </div>
              <p className="text-2xl font-bold tabular-nums">{formatShekels(c.totalOwed)}</p>
              <p className="text-sm text-muted-foreground">
                {debtCopy.lastSync}: {formatSyncedAt(c.syncedAt)}
              </p>
              {c.syncError && (
                <p role="alert" className="rounded-md bg-destructive/5 p-2 text-sm text-destructive">
                  {c.syncError}
                </p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>{debtCopy.remindersOn}</AlertDialogTitle>
            <AlertDialogDescription>{confirming ? debtCopy.enableConfirm(confirming.nameHe) : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ביטול</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirming) save(confirming, true);
                setConfirming(null);
              }}
            >
              הפעל תזכורות
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
