"use client";

import type { ReactNode } from "react";
import { Loader2, RefreshCw } from "lucide-react";

import { QueryBoundary } from "@/components/hashavshevet/query-boundary";
import { Button } from "@/components/ui/button";
import { agingCopy } from "@/lib/agings/copy";
import type { AgingKind } from "@/lib/agings/types";
import type { AgingCompanyDto } from "@/queries/agings";

import { useSyncCompanies } from "./use-sync-companies";

interface AgingShellProps {
  kind: AgingKind;
  query: { isPending: boolean; isError: boolean; refetch: () => unknown };
  companies: readonly AgingCompanyDto[];
  /** Buttons next to "סנכרן עכשיו". */
  actions?: ReactNode;
  children: ReactNode;
}

/** The frame all three agings share: title, sync button, and the loading and error states. */
export function AgingShell({ kind, query, companies, actions, children }: AgingShellProps) {
  const { run, progress } = useSyncCompanies(kind);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-bold">{agingCopy.titles[kind]}</h1>
          <p className="mt-1 text-muted-foreground">{agingCopy.subtitles[kind]}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <Button onClick={() => void run(companies)} disabled={progress !== null || companies.length === 0}>
            {progress ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
            {progress ?? agingCopy.syncNow}
          </Button>
        </div>
      </div>
      <QueryBoundary
        isPending={query.isPending}
        isError={query.isError}
        isEmpty={false}
        onRetry={() => void query.refetch()}
        loadingLabel={agingCopy.loading}
        errorMessage={agingCopy.loadFailed}
        retryLabel={agingCopy.retry}
        empty={null}
      >
        <div className="space-y-6">{children}</div>
      </QueryBoundary>
    </div>
  );
}
