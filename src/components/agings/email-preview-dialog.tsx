"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { agingCopy } from "@/lib/agings/copy";
import type { AgingEmail } from "@/lib/agings/emails";
import type { AgingKind } from "@/lib/agings/types";
import { useAgingPreview } from "@/queries/agings";

function Envelope({ email }: { email: AgingEmail }) {
  const rows: Array<[string, readonly string[]]> = [
    [agingCopy.previewTo, email.to],
    ...(email.cc.length > 0 ? [[agingCopy.previewCc, email.cc] as [string, readonly string[]]] : []),
    [agingCopy.previewReplyTo, email.replyTo],
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      {rows.map(([label, addresses]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd>
            {addresses.length > 0 ? (
              <bdi dir="ltr">{addresses.join(", ")}</bdi>
            ) : (
              <span className="text-destructive">{agingCopy.noRecipient}</span>
            )}
          </dd>
        </div>
      ))}
      <dt className="text-muted-foreground">{agingCopy.previewSubject}</dt>
      <dd className="font-medium">{email.subject}</dd>
    </dl>
  );
}

interface EmailPreviewDialogProps {
  kind: AgingKind;
  /** null keeps the dialog closed. */
  target: { id: string; title: string } | null;
  onClose: () => void;
}

/** The email as the server would send it, in a sandboxed iframe so nothing in it can run. */
export function EmailPreviewDialog({ kind, target, onClose }: EmailPreviewDialogProps) {
  const preview = useAgingPreview(kind, target?.id ?? null);
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl" className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {agingCopy.preview}: {target?.title}
          </DialogTitle>
          <DialogDescription>{agingCopy.previewNote}</DialogDescription>
        </DialogHeader>
        {preview.isPending && <Skeleton className="h-[60vh] w-full" />}
        {preview.isError && (
          <div role="alert" className="space-y-3 rounded-md bg-muted p-4 text-sm">
            <p>{preview.error.message || agingCopy.previewFailed}</p>
            <Button size="sm" variant="outline" onClick={() => void preview.refetch()}>
              {agingCopy.retry}
            </Button>
          </div>
        )}
        {preview.isSuccess && (
          <div className="space-y-3">
            <Envelope email={preview.data} />
            <iframe
              title={preview.data.subject}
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
