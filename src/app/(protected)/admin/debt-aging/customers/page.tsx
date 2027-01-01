"use client";

import { AgingShell } from "@/components/agings/aging-shell";
import { CompaniesGrid } from "@/components/agings/companies-grid";
import { CustomersTable } from "@/components/agings/customers-table";
import { EmptyBlock, LoadingBlock } from "@/components/hashavshevet/query-boundary";
import { Card, CardContent } from "@/components/ui/card";
import { useAdminAuth } from "@/hooks/use-admin-auth";
import { agingCopy } from "@/lib/agings/copy";
import { useAging } from "@/queries/agings";

/** Customers (sort code 100) that have not paid, and the reminders they get. */
export default function CustomerAgingPage() {
  const { isAuthorized, isPending, isSuperUser } = useAdminAuth();
  const query = useAging("customers", isAuthorized);
  if (isPending) return <LoadingBlock label={agingCopy.loading} />;
  if (!isAuthorized) return null; // useAdminAuth is redirecting

  const data = query.data;
  return (
    <AgingShell kind="customers" query={query} companies={data?.companies ?? []}>
      {data && (
        <>
          <CompaniesGrid kind="customers" companies={data.companies} isSuperUser={isSuperUser} />
          <Card>
            <CardContent className="pt-6">
              {data.plans.length === 0 ? (
                <EmptyBlock title={agingCopy.customers.empty} />
              ) : (
                <CustomersTable plans={data.plans} clients={data.clients} />
              )}
            </CardContent>
          </Card>
        </>
      )}
    </AgingShell>
  );
}
