"use client";

import { useState } from "react";
import { toast } from "sonner";

import { agingCopy } from "@/lib/agings/copy";
import type { AgingKind } from "@/lib/agings/types";
import { shortCompanyName } from "@/lib/debt-aging/copy";
import { useSyncAgingCompany, type AgingCompanyDto } from "@/queries/agings";

/** Pulls the companies one after another, each in its own request, so one failure never stops the rest. */
export function useSyncCompanies(kind: AgingKind) {
  const sync = useSyncAgingCompany(kind);
  const [progress, setProgress] = useState<string | null>(null);

  const run = async (companies: readonly AgingCompanyDto[]): Promise<void> => {
    const failed: string[] = [];
    for (const [i, company] of companies.entries()) {
      const name = shortCompanyName(company.nameHe);
      setProgress(agingCopy.syncingOf(name, i + 1, companies.length));
      try {
        const result = await sync.mutateAsync(company.companyId);
        if (result.kind === "failed") failed.push(name);
      } catch {
        // Logged by the request helper.
        failed.push(name);
      }
    }
    setProgress(null);
    if (failed.length === 0) toast.success(agingCopy.syncDone);
    else toast.warning(agingCopy.syncPartial(failed.join(", ")));
  };

  return { run, progress };
}
