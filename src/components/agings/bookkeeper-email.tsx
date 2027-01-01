"use client";

import { Eye } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { agingCopy } from "@/lib/agings/copy";
import { usePatchAgingCompany, type AgingCompanyDto } from "@/queries/agings";

/** On a supplier company's card: who gets its monthly report, and what it looks like now. */
export function BookkeeperEmail({ company, onPreview }: { company: AgingCompanyDto; onPreview: () => void }) {
  const patch = usePatchAgingCompany("suppliers");
  const [email, setEmail] = useState(company.reportEmail ?? "");
  const changed = email.trim() !== (company.reportEmail ?? "");

  const save = (e: FormEvent) => {
    e.preventDefault();
    patch.mutate(
      { id: company.companyId, reportEmail: email.trim() },
      {
        onSuccess: () => toast.success(agingCopy.saved),
        onError: (err) => toast.error(err.message || agingCopy.updateFailed),
      }
    );
  };

  return (
    <form onSubmit={save} className="space-y-2 pt-1">
      <Input
        type="email"
        dir="ltr"
        aria-label={`${agingCopy.suppliers.bookkeeperEmail}: ${company.nameHe}`}
        placeholder={agingCopy.suppliers.bookkeeperEmail}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <div className="flex gap-2">
        {changed && (
          <Button type="submit" size="sm" disabled={patch.isPending}>
            {agingCopy.save}
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" onClick={onPreview}>
          <Eye className="size-4" aria-hidden />
          {agingCopy.preview}
        </Button>
      </div>
    </form>
  );
}
