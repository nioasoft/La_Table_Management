"use client";

import { Eye } from "lucide-react";
import { useState } from "react";

import { AccountMapping } from "@/components/agings/account-mapping";
import { AgingShell } from "@/components/agings/aging-shell";
import { CompaniesGrid } from "@/components/agings/companies-grid";
import { EmailPreviewDialog } from "@/components/agings/email-preview-dialog";
import { PairsTable } from "@/components/agings/pairs-table";
import { ReportSettings } from "@/components/agings/report-settings";
import { EmptyBlock, LoadingBlock } from "@/components/hashavshevet/query-boundary";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAdminAuth } from "@/hooks/use-admin-auth";
import { agingCopy } from "@/lib/agings/copy";
import { useAging } from "@/queries/agings";

const t = agingCopy.intercompany;

/** What the group's companies owe each other (sort code 250), one set of books against the other. */
export default function IntercompanyAgingPage() {
  const { isAuthorized, isPending, isSuperUser } = useAdminAuth();
  const query = useAging("intercompany", isAuthorized);
  const [previewing, setPreviewing] = useState(false);
  if (isPending) return <LoadingBlock label={agingCopy.loading} />;
  if (!isAuthorized) return null; // useAdminAuth is redirecting

  const data = query.data;
  const unmapped = data?.accounts.filter((a) => !a.counterCompanyId).length ?? 0;
  const preview = (
    <Button variant="outline" onClick={() => setPreviewing(true)}>
      <Eye aria-hidden="true" />
      {agingCopy.preview}
    </Button>
  );
  return (
    <AgingShell kind="intercompany" query={query} companies={data?.companies ?? []} actions={preview}>
      {data && (
        <>
          {unmapped > 0 && (
            <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30">
              {t.unmapped(unmapped)}. {t.unmappedHint}
            </p>
          )}
          <Card>
            <CardContent className="pt-6">
              {data.pairs.length === 0 ? <EmptyBlock title={t.empty} /> : <PairsTable pairs={data.pairs} />}
            </CardContent>
          </Card>
          {data.accounts.length > 0 && <AccountMapping accounts={data.accounts} companies={data.companies} />}
          <ReportSettings kind="intercompany" settings={data.settings} isSuperUser={isSuperUser} />
          <CompaniesGrid kind="intercompany" companies={data.companies} isSuperUser={isSuperUser} />
        </>
      )}
      <EmailPreviewDialog
        kind="intercompany"
        target={previewing ? { id: "all", title: agingCopy.titles.intercompany } : null}
        onClose={() => setPreviewing(false)}
      />
    </AgingShell>
  );
}
