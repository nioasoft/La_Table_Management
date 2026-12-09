"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { debtCopy } from "@/lib/debt-aging/copy";
import type { DebtReminderPreview } from "@/lib/debt-aging/send";
import { useDebtReminderPreview } from "@/queries/debt-aging";

interface ReminderPreviewDialogProps {
  /** The supplier whose email is shown; null keeps the dialog closed. */
  supplier: { id: string; name: string } | null;
  onClose: () => void;
}

function Envelope({ preview }: { preview: DebtReminderPreview }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      <dt className="text-muted-foreground">{debtCopy.previewTo}</dt>
      <dd dir="ltr" className="text-end">
        {preview.to ?? <span className="text-destructive">{debtCopy.noEmail}</span>}
      </dd>
      <dt className="text-muted-foreground">{debtCopy.previewReplyTo}</dt>
      <dd dir="ltr" className="text-end">{preview.replyTo.join(", ")}</dd>
      <dt className="text-muted-foreground">{debtCopy.previewSubject}</dt>
      <dd className="font-medium">{preview.subject}</dd>
    </dl>
  );
}

/**
 * "נוסח המייל": the reminder a supplier would get today, as the server renders
 * it for sending. The HTML sits in a sandboxed iframe, so its styles stay apart
 * from the app and nothing in it can run.
 */
export function ReminderPreviewDialog({ supplier, onClose }: ReminderPreviewDialogProps) {
  const preview = useDebtReminderPreview(supplier?.id ?? null);

  return (
    <Dialog open={supplier !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl" className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{supplier ? debtCopy.previewTitle(supplier.name) : ""}</DialogTitle>
          <DialogDescription>{debtCopy.previewNote}</DialogDescription>
        </DialogHeader>

        {preview.isPending && <Skeleton className="h-[60vh] w-full" />}

        {preview.isError && (
          <div role="alert" className="space-y-3 rounded-md bg-destructive/5 p-4 text-sm text-destructive">
            <p>{preview.error.message || debtCopy.previewFailed}</p>
            <Button size="sm" variant="outline" onClick={() => preview.refetch()}>
              {debtCopy.retry}
            </Button>
          </div>
        )}

        {preview.isSuccess && (
          <div className="space-y-3">
            <Envelope preview={preview.data} />
            <iframe
              title={debtCopy.previewTitle(preview.data.supplierName)}
              srcDoc={preview.data.html}
              sandbox=""
              className="h-[60vh] w-full rounded-md border bg-white"
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
