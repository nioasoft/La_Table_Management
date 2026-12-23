"use client";

import { useState } from "react";

import { LoadingBlock } from "@/components/hashavshevet/query-boundary";
import { ErrorNotice } from "@/components/hashavshevet/preview-notices";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { shortCompanyName } from "@/lib/debt-aging/copy";
import { pnlCopy } from "@/lib/pnl/copy";
import { useSaveUserCompanies, useUserCompanies, type UserCompaniesDto } from "@/queries/pnl";

interface UserCompaniesDialogProps {
  user: { id: string; name: string };
  saveLabel: string;
  onClose: () => void;
  /** Runs after the restaurants were saved, before the dialog closes. An error it throws is shown here. */
  onSaved?: () => Promise<void>;
}

function CompanyPicker({ data, saveLabel, onSave }: { data: UserCompaniesDto; saveLabel: string; onSave: (ids: string[]) => Promise<void> }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set(data.selected));
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const set = (ids: readonly string[], on: boolean) => {
    const next = new Set(selected);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    setSelected(next);
  };
  const all = data.companies.map((c) => c.id);
  const count = all.filter((id) => selected.has(id)).length;
  const save = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await onSave(all.filter((id) => selected.has(id)));
    } catch (err) {
      console.error("Saving a user's restaurants failed", err);
      setError(err instanceof Error ? err.message : pnlCopy.updateFailed);
      setIsSaving(false);
    }
  };
  return (
    <>
      <ul className="space-y-1">
        <li className="flex items-center gap-2 border-b pb-2">
          <Checkbox
            id="pnl-company-all"
            checked={count === all.length ? true : count > 0 ? "indeterminate" : false}
            onCheckedChange={(on) => set(all, on === true)}
          />
          <Label htmlFor="pnl-company-all" className="flex-1 cursor-pointer py-1 font-medium">
            {pnlCopy.allCompanies}
          </Label>
        </li>
        {data.companies.map((c) => (
          <li key={c.id} className="flex items-center gap-2">
            <Checkbox id={`pnl-company-${c.id}`} checked={selected.has(c.id)} onCheckedChange={(on) => set([c.id], on === true)} />
            <Label htmlFor={`pnl-company-${c.id}`} className="flex-1 cursor-pointer py-1 font-normal">
              {shortCompanyName(c.nameHe)}
            </Label>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" disabled={isSaving || count === 0} onClick={save}>
          {saveLabel}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Which restaurants a view-only user sees: one, several or all. */
export function UserCompaniesDialog({ user, saveLabel, onClose, onSaved }: UserCompaniesDialogProps) {
  const companies = useUserCompanies(user.id);
  const save = useSaveUserCompanies(user.id);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-start">{pnlCopy.userCompaniesTitle(user.name)}</DialogTitle>
          <DialogDescription className="text-start">{pnlCopy.userCompaniesHint}</DialogDescription>
        </DialogHeader>
        {companies.isPending ? (
          <LoadingBlock label={pnlCopy.companiesLoading} />
        ) : companies.isError ? (
          <ErrorNotice message={companies.error.message} onRefresh={() => companies.refetch()} actionLabel={pnlCopy.retry} />
        ) : companies.data.companies.length === 0 ? (
          <p className="text-sm text-muted-foreground">{pnlCopy.noCompanies}</p>
        ) : (
          <CompanyPicker
            data={companies.data}
            saveLabel={saveLabel}
            onSave={async (companyIds) => {
              await save.mutateAsync(companyIds);
              await onSaved?.();
              onClose();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
