"use client";

import { useState } from "react";
import { toast } from "sonner";

import { shortCompanyName } from "@/lib/debt-aging/copy";
import { pnlCopy } from "@/lib/pnl/copy";
import { useRefreshCompany, type PnlCompanyDto } from "@/queries/pnl";

/**
 * Refreshes companies one after another, each in its own request, so one
 * company's failure never stops the rest. `progress` is the company being read now.
 */
export function useRefreshCompanies() {
  const refresh = useRefreshCompany();
  const [progress, setProgress] = useState<string | null>(null);

  const run = async (companies: readonly PnlCompanyDto[], month: string): Promise<void> => {
    const failed: string[] = [];
    let lastError = "";
    for (const [i, company] of companies.entries()) {
      const name = shortCompanyName(company.nameHe);
      setProgress(companies.length === 1 ? pnlCopy.refreshing : pnlCopy.refreshingOf(name, i + 1, companies.length));
      try {
        await refresh.mutateAsync({ companyId: company.id, month });
      } catch (err) {
        failed.push(name);
        lastError = err instanceof Error ? err.message : pnlCopy.updateFailed;
      }
    }
    setProgress(null);
    if (companies.length === 1) {
      if (failed.length === 0) toast.success(pnlCopy.refreshDone(shortCompanyName(companies[0].nameHe)));
      else toast.error(lastError);
    } else if (failed.length === 0) toast.success(pnlCopy.refreshAllDone(companies.length));
    else toast.warning(pnlCopy.refreshAllPartial(companies.length - failed.length, failed.join(", ")));
  };

  return { run, progress };
}
