"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { EmptyBlock, QueryBoundary } from "@/components/hashavshevet/query-boundary";
import { AccountsCard } from "@/components/pnl/accounts-card";
import { RentCard } from "@/components/pnl/rent-card";
import { SortCodesCard } from "@/components/pnl/sort-codes-card";
import { TargetsCard } from "@/components/pnl/targets-card";
import { Button } from "@/components/ui/button";
import { shortCompanyName } from "@/lib/debt-aging/copy";
import { pnlCopy } from "@/lib/pnl/copy";
import { usePnlCompanies, usePnlSettings, useSavePnlSetting } from "@/queries/pnl";
import type { PnlSettingsPatch } from "@/schemas/pnl";

/** One company's P&L settings. Every change is saved as it is made and shows in the report at once. */
export default function PnlSettingsPage() {
  const { companyId } = useParams<{ companyId: string }>();
  const reportQuery = new URLSearchParams({ ...Object.fromEntries(useSearchParams()), company: companyId });
  const settings = usePnlSettings(companyId);
  const companies = usePnlCompanies().data;
  const company = companies?.companies.find((c) => c.id === companyId);
  const save = useSavePnlSetting(companyId);

  const onSave = (patch: PnlSettingsPatch) =>
    save.mutate(patch, {
      onSuccess: () => toast.success(pnlCopy.saved),
      onError: (err) => toast.error(err.message),
    });

  /** true = saved. */
  const onSaveRent = (patch: PnlSettingsPatch): Promise<boolean> =>
    save.mutateAsync(patch).then(
      () => {
        toast.success(pnlCopy.saved);
        return true;
      },
      (err: Error) => {
        toast.error(err.message);
        return false;
      }
    );

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-2xl font-bold">{company ? pnlCopy.settingsTitle(shortCompanyName(company.nameHe)) : pnlCopy.settings}</h1>
        <Button variant="outline" asChild>
          <Link href={`/admin/pnl?${reportQuery.toString()}`}>
            <ArrowRight aria-hidden="true" />
            {pnlCopy.backToReport}
          </Link>
        </Button>
      </div>
      <QueryBoundary
        isPending={settings.isPending}
        isError={settings.isError}
        isEmpty={settings.data?.accounts.length === 0}
        onRetry={() => settings.refetch()}
        loadingLabel={pnlCopy.settingsLoading}
        errorMessage={settings.error?.message ?? pnlCopy.settingsFailed}
        retryLabel={pnlCopy.retry}
        empty={<EmptyBlock title={pnlCopy.settingsEmpty} />}
      >
        {settings.data && (
          <div className="space-y-6">
            <TargetsCard settings={settings.data} onSave={onSave} />
            {companies && <RentCard settings={settings.data} defaultMonth={companies.defaultMonth} saving={save.isPending} onSave={onSaveRent} />}
            <SortCodesCard settings={settings.data} saving={save.isPending} onSave={onSave} />
            <AccountsCard settings={settings.data} saving={save.isPending} onSave={onSave} />
          </div>
        )}
      </QueryBoundary>
    </div>
  );
}
