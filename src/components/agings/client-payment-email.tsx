"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { agingCopy } from "@/lib/agings/copy";
import { useClientPaymentEmail, usePatchAgingClient } from "@/queries/agings";

const t = agingCopy.customers;

/**
 * On the client card: the bookkeeping address payment reminders go to. Saved by
 * its own button and not with the card's form, because it lives in its own table.
 */
export function ClientPaymentEmail({ clientId }: { clientId: string }) {
  const saved = useClientPaymentEmail(clientId);
  const patch = usePatchAgingClient();
  const [draft, setDraft] = useState<string | null>(null);
  const current = saved.data?.paymentEmail ?? "";
  const value = draft ?? current;

  const save = () =>
    patch.mutate(
      { id: clientId, paymentEmail: value.trim() },
      {
        onSuccess: () => toast.success(agingCopy.saved),
        onError: (err) => toast.error(err.message || agingCopy.updateFailed),
      }
    );

  return (
    <div className="space-y-2">
      <Label htmlFor="client-payment-email">{t.emailLabel}</Label>
      <div className="flex gap-2">
        <Input
          id="client-payment-email"
          type="email"
          dir="ltr"
          value={value}
          disabled={!saved.isSuccess}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          disabled={!saved.isSuccess || patch.isPending || value.trim() === current}
          onClick={save}
        >
          {agingCopy.save}
        </Button>
      </div>
      {saved.isError ? (
        <p role="alert" className="text-xs text-destructive">
          {agingCopy.loadFailed}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">{t.cardEmailHint}</p>
      )}
    </div>
  );
}
