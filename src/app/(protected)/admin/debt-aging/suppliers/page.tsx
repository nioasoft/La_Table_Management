"use client";

import { useState } from "react";

import { AgingShell } from "@/components/agings/aging-shell";
import { BookkeeperEmail } from "@/components/agings/bookkeeper-email";
import { CompaniesGrid } from "@/components/agings/companies-grid";
import { EmailPreviewDialog } from "@/components/agings/email-preview-dialog";
import { ReportSettings } from "@/components/agings/report-settings";
import { SupplierBalancesTable } from "@/components/agings/suppliers-table";
import { EmptyBlock, LoadingBlock } from "@/components/hashavshevet/query-boundary";
import { Card, CardContent } from "@/components/ui/card";
import { useAdminAuth } from "@/hooks/use-admin-auth";
import { agingCopy } from "@/lib/agings/copy";
import { formatIsraeliDate, shortCompanyName } from "@/lib/debt-aging/copy";
import { useAging } from "@/queries/agings";

/** Supplier balances (sort code 200) that need the bookkeeper, and the monthly report about them. */
export default function SupplierAgingPage() {
  const { isAuthorized, isPending, isSuperUser } = useAdminAuth();
  const query = useAging("suppliers", isAuthorized);
  const [previewing, setPreviewing] = useState<{ id: string; title: string } | null>(null);
  if (isPending) return <LoadingBlock label={agingCopy.loading} />;
  if (!isAuthorized) return null; // useAdminAuth is redirecting

  const data = query.data;
  return (
    <AgingShell kind="suppliers" query={query} companies={data?.companies ?? []}>
      {data && (
        <>
          <Card>
            <CardContent className="space-y-4 pt-6">
              <p className="text-sm text-muted-foreground">{agingCopy.suppliers.cutoff(formatIsraeliDate(data.cutoff))}</p>
              {data.rows.length === 0 ? (
                <EmptyBlock title={agingCopy.suppliers.empty} />
              ) : (
                <SupplierBalancesTable
                  rows={data.rows}
                  companyNames={new Map(data.companies.map((c) => [c.companyId, c.nameHe]))}
                />
              )}
            </CardContent>
          </Card>
          <CompaniesGrid
            kind="suppliers"
            companies={data.companies}
            isSuperUser={isSuperUser}
            footer={(c) => (
              <BookkeeperEmail
                company={c}
                onPreview={() => setPreviewing({ id: c.companyId, title: shortCompanyName(c.nameHe) })}
              />
            )}
          />
          <ReportSettings kind="suppliers" settings={data.settings} isSuperUser={isSuperUser} />
        </>
      )}
      <EmailPreviewDialog kind="suppliers" target={previewing} onClose={() => setPreviewing(null)} />
    </AgingShell>
  );
}
