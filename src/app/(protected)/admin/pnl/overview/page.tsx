"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { ErrorNotice } from "@/components/hashavshevet/preview-notices";
import { EmptyBlock, LoadingBlock, QueryBoundary } from "@/components/hashavshevet/query-boundary";
import { MonthPicker } from "@/components/pnl/month-picker";
import { OverviewTable } from "@/components/pnl/overview-table";
import { Button } from "@/components/ui/button";
import { pnlCopy } from "@/lib/pnl/copy";
import { monthLabel } from "@/lib/pnl/months";
import { usePnlCompanies, usePnlOverview } from "@/queries/pnl";
import { pnlMonthSchema } from "@/schemas/pnl";

function OverviewScreen({ defaultMonth }: { defaultMonth: string }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const month = pnlMonthSchema.safeParse(params.get("month")).data ?? defaultMonth;
  const overview = usePnlOverview(month);
  return (
    <div className="space-y-4">
      <MonthPicker month={month} defaultMonth={defaultMonth} onMonth={(m) => router.replace(`${pathname}?month=${m}`, { scroll: false })} />
      <QueryBoundary
        isPending={overview.isPending}
        isError={overview.isError}
        isEmpty={!overview.data?.companies.some((c) => c.hasData)}
        onRetry={() => overview.refetch()}
        loadingLabel={pnlCopy.overviewLoading}
        errorMessage={overview.error?.message ?? pnlCopy.overviewFailed}
        retryLabel={pnlCopy.retry}
        empty={<EmptyBlock title={pnlCopy.empty(monthLabel(month))} />}
      >
        {overview.data && <OverviewTable overview={overview.data} />}
      </QueryBoundary>
    </div>
  );
}

function OverviewGate() {
  const companies = usePnlCompanies();
  if (companies.isPending) return <LoadingBlock label={pnlCopy.overviewLoading} />;
  if (companies.isError) return <ErrorNotice message={companies.error.message} onRefresh={() => companies.refetch()} actionLabel={pnlCopy.retry} />;
  if (!companies.data.canEdit) return <EmptyBlock title={pnlCopy.overviewNoAccess} />;
  return <OverviewScreen defaultMonth={companies.data.defaultMonth} />;
}

/** The restaurants side by side, one month, by section. Only for whoever manages the P&L. */
export default function PnlOverviewPage() {
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ms-3 mb-1">
          <Link href="/admin/pnl">
            <ArrowRight aria-hidden="true" />
            {pnlCopy.backToReport}
          </Link>
        </Button>
        <h1 className="text-2xl font-bold">{pnlCopy.overviewTitle}</h1>
        <p className="mt-1 text-muted-foreground">{pnlCopy.overviewHint}</p>
      </div>
      <Suspense fallback={<LoadingBlock label={pnlCopy.overviewLoading} />}>
        <OverviewGate />
      </Suspense>
    </div>
  );
}
