"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { agingCopy } from "@/lib/agings/copy";
import type { CustomerPlan } from "@/lib/agings/customers";
import { usePatchAgingAccount, usePatchAgingClient } from "@/queries/agings";

const t = agingCopy.customers;
/** Radix Select cannot hold an empty value. */
const NO_CLIENT = "none";

interface CustomerSettingsFormProps {
  plan: CustomerPlan;
  clients: ReadonlyArray<{ id: string; name: string }>;
  onClose: () => void;
}

function CustomerSettingsForm({ plan, clients, onClose }: CustomerSettingsFormProps) {
  const account = usePatchAgingAccount("customers");
  const client = usePatchAgingClient();
  const [email, setEmail] = useState(plan.email ?? "");
  const [terms, setTerms] = useState(String(plan.termsDays));
  const [paused, setPaused] = useState(plan.paused);
  const [linked, setLinked] = useState(plan.clientId ?? NO_CLIENT);
  const saving = account.isPending || client.isPending;

  /** Linking moves the account under the card; the card's own settings then apply. */
  const relinked = linked !== (plan.clientId ?? NO_CLIENT);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    // Only what changed: an address or terms that come from the card must keep following the card.
    const patch = {
      ...(email.trim() !== (plan.email ?? "") ? { value: email.trim() } : {}),
      ...(Number(terms) !== plan.termsDays || terms === "" ? { termsDays: terms === "" ? null : Number(terms) } : {}),
      ...(paused !== plan.paused ? { paused } : {}),
    };
    const { value, ...rest } = patch;
    try {
      if (relinked) {
        for (const line of plan.lines) {
          await account.mutateAsync({
            companyId: line.companyId,
            accountKey: line.accountKey,
            clientId: linked === NO_CLIENT ? null : linked,
          });
        }
      } else if (plan.clientId) {
        await client.mutateAsync({ id: plan.clientId, ...rest, ...(value !== undefined ? { paymentEmail: value } : {}) });
      } else {
        const [line] = plan.lines;
        await account.mutateAsync({
          companyId: line.companyId,
          accountKey: line.accountKey,
          ...rest,
          ...(value !== undefined ? { email: value } : {}),
        });
      }
      toast.success(agingCopy.saved);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : agingCopy.updateFailed);
    }
  };

  return (
    <form onSubmit={(e) => void save(e)} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="customer-client">{t.linkLabel}</Label>
        <Select dir="rtl" value={linked} onValueChange={setLinked}>
          <SelectTrigger id="customer-client">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_CLIENT}>{t.linkNone}</SelectItem>
            {clients.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {relinked && <p className="text-xs text-muted-foreground">{t.relinkHint}</p>}
      </div>
      <fieldset disabled={relinked} className="space-y-4 disabled:opacity-50">
        <div className="space-y-2">
          <Label htmlFor="customer-email">{t.emailLabel}</Label>
          <Input id="customer-email" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="customer-terms">{t.termsLabel}</Label>
          <Input
            id="customer-terms"
            type="number"
            min={0}
            max={180}
            placeholder={t.termsPlaceholder}
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
          />
          {plan.unreadTerms && <p className="text-xs text-muted-foreground">{t.unreadTerms(plan.unreadTerms)}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="customer-paused" checked={paused} onCheckedChange={(v) => setPaused(v === true)} />
          <Label htmlFor="customer-paused">{t.pausedLabel}</Label>
        </div>
      </fieldset>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {agingCopy.cancel}
        </Button>
        <Button type="submit" disabled={saving}>
          {agingCopy.save}
        </Button>
      </DialogFooter>
    </form>
  );
}

interface CustomerSettingsDialogProps {
  /** null keeps the dialog closed. */
  plan: CustomerPlan | null;
  clients: ReadonlyArray<{ id: string; name: string }>;
  onClose: () => void;
}

/** Who gets a customer's reminders, and by which terms. */
export function CustomerSettingsDialog({ plan, clients, onClose }: CustomerSettingsDialogProps) {
  return (
    <Dialog open={plan !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl">
        <DialogHeader>
          <DialogTitle>{plan ? t.editTitle(plan.name) : ""}</DialogTitle>
          <DialogDescription>{t.editNote}</DialogDescription>
        </DialogHeader>
        {plan && <CustomerSettingsForm key={plan.partyKey} plan={plan} clients={clients} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
