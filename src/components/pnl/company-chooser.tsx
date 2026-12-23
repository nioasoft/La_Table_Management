import Link from "next/link";

import { Button } from "@/components/ui/button";
import { shortCompanyName } from "@/lib/debt-aging/copy";
import { pnlCopy } from "@/lib/pnl/copy";
import type { PnlCompanyDto } from "@/queries/pnl";

/** The report never opens on a restaurant by itself: corrections were made in the wrong one. */
export function CompanyChooser({ companies, hrefOf }: { companies: readonly PnlCompanyDto[]; hrefOf: (companyId: string) => string }) {
  return (
    <section aria-labelledby="pnl-choose-company" className="space-y-3">
      <h2 id="pnl-choose-company" className="text-lg font-medium">
        {pnlCopy.chooseCompany}
      </h2>
      <ul className="grid max-w-3xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {companies.map((c) => (
          <li key={c.id}>
            <Button variant="outline" asChild className="h-14 w-full justify-start text-base">
              <Link href={hrefOf(c.id)}>{shortCompanyName(c.nameHe)}</Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
