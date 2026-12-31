"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { CompaniesStrip } from "@/components/debt-aging/companies-strip";
import { SuppliersTable } from "@/components/debt-aging/suppliers-table";
import { EmptyBlock, LoadingBlock, QueryBoundary } from "@/components/hashavshevet/query-boundary";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAdminAuth } from "@/hooks/use-admin-auth";
import { debtCopy } from "@/lib/debt-aging/copy";
import { useDebtOverview, useSyncDebts } from "@/queries/debt-aging";

/** Supplier commission debts from Hashavshevet's aging report, and the payment reminders they trigger. */
export default function DebtAgingPage() {
  const { isAuthorized, isPending, isSuperUser } = useAdminAuth();
  const overview = useDebtOverview();
  const sync = useSyncDebts();

  if (isPending) return <LoadingBlock label={debtCopy.syncing} />;
  if (!isAuthorized) return null; // useAdminAuth is redirecting

  const runSync = () =>
    sync.mutate(undefined, {
      onSuccess: ({ results }) => {
        const failed = results.filter((r) => r.kind === "failed");
        if (failed.length === 0) toast.success(debtCopy.syncDone);
        else toast.warning(`${debtCopy.syncFailed}: ${failed.map((f) => f.companyName).join(", ")}`);
      },
      onError: (err) => toast.error(err.message || debtCopy.syncFailed),
    });

  const data = overview.data;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{debtCopy.pageTitle}</h1>
          <p className="mt-1 text-muted-foreground">{debtCopy.pageSubtitle}</p>
        </div>
        <Button onClick={runSync} disabled={sync.isPending}>
          {sync.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
          {sync.isPending ? debtCopy.syncing : debtCopy.syncNow}
        </Button>
      </div>

      <QueryBoundary
        isPending={overview.isPending}
        isError={overview.isError}
        isEmpty={false}
        onRetry={() => overview.refetch()}
        loadingLabel={debtCopy.syncing}
        errorMessage={debtCopy.loadFailed}
        retryLabel={debtCopy.retry}
        empty={null}
      >
        {data && (
          <div className="space-y-6">
            <CompaniesStrip companies={data.companies} isSuperUser={isSuperUser} />
            <Card>
              <CardContent className="pt-6">
                {data.plans.length === 0 ? (
                  <EmptyBlock title={debtCopy.empty} />
                ) : (
                  <SuppliersTable plans={data.plans} />
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </QueryBoundary>
    </div>
  );
}
