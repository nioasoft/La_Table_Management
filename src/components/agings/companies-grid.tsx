"use client";

import type { ReactNode } from "react";
import { toast } from "sonner";

import { Card, CardContent } from "@/components/ui/card";
import { agingCopy } from "@/lib/agings/copy";
import type { AgingKind } from "@/lib/agings/types";
import { formatShekels, shortCompanyName } from "@/lib/debt-aging/copy";
import { usePatchAgingCompany, type AgingCompanyDto } from "@/queries/agings";

import { SendingSwitch } from "./sending-switch";

function formatSyncedAt(iso: string | null): string {
  if (!iso) return agingCopy.neverSynced;
  return new Date(iso).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" });
}

interface CompaniesGridProps {
  kind: AgingKind;
  companies: readonly AgingCompanyDto[];
  isSuperUser: boolean;
  /** Extra content per company, e.g. the bookkeeper's address. */
  footer?: (company: AgingCompanyDto) => ReactNode;
}

/** One card per company: its total, its last pull, and (except intercompany) its sending switch. */
export function CompaniesGrid({ kind, companies, isSuperUser, footer }: CompaniesGridProps) {
  const patch = usePatchAgingCompany(kind);
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {companies.map((c) => (
        <Card key={c.companyId}>
          <CardContent className="space-y-2 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold" title={c.nameHe}>
                {shortCompanyName(c.nameHe)}
              </p>
              {kind !== "intercompany" && (
                <SendingSwitch
                  on={c.sendingEnabled}
                  disabled={!isSuperUser || patch.isPending}
                  label={c.nameHe}
                  confirmText={agingCopy.enableConfirm[kind](shortCompanyName(c.nameHe))}
                  onChange={(sendingEnabled) =>
                    patch.mutate(
                      { id: c.companyId, sendingEnabled },
                      { onError: (err) => toast.error(err.message || agingCopy.updateFailed) }
                    )
                  }
                />
              )}
            </div>
            <p className="text-xl font-bold tabular-nums" dir="ltr">
              {formatShekels(c.total)}
            </p>
            <p className="text-sm text-muted-foreground">
              {agingCopy.lastSync}: {formatSyncedAt(c.syncedAt)}
            </p>
            {c.syncError && (
              <p role="alert" className="rounded-md bg-destructive/5 p-2 text-sm text-destructive">
                {c.syncError}
              </p>
            )}
            {footer?.(c)}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
