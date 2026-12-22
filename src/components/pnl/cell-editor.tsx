"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AccountCell } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import { formatExact } from "@/lib/pnl/format";
import { useSavePnlCell } from "@/queries/pnl";
import { pnlCellSchema } from "@/schemas/pnl";

import { MarkTag } from "./cell-mark";

interface CellEditorProps {
  companyId: string;
  accountKey: string;
  month: string;
  cell: AccountCell;
  /** Amounts are typed as shown, a cost as a positive number, and saved in Hashavshevet's sign. */
  sign: 1 | -1;
}

/** Reut's say on one amount: a number of her own, "checked", and a note. */
export function CellEditor({ companyId, accountKey, month, cell, sign }: CellEditorProps) {
  const isManual = cell.mark === "manual";
  const [amount, setAmount] = useState(isManual ? String(cell.amount) : "");
  const [note, setNote] = useState(cell.note ?? "");
  const save = useSavePnlCell(companyId);

  const submit = (change: { amount: string; checked: boolean; note: string }) => {
    const typed = change.amount.replace(/[,₪\s]/g, "");
    const parsed = pnlCellSchema.safeParse({
      accountKey,
      month,
      manualAmount: typed === "" ? null : sign * Number(typed) + 0,
      checked: change.checked,
      note: change.note,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }
    save.mutate(parsed.data, {
      onSuccess: () => toast.success(pnlCopy.saved),
      onError: (err) => toast.error(err.message),
    });
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit({ amount, note, checked: cell.mark === "checked" });
  };
  const clear = () => {
    setAmount("");
    submit({ amount: "", note, checked: false });
  };

  return (
    <form onSubmit={onSubmit} className="w-72 max-w-full space-y-3 rounded-md border bg-background p-3">
      <p className="flex items-center gap-2 font-medium">
        {pnlCopy.cellTitle}
        {cell.mark && <MarkTag mark={cell.mark} />}
      </p>
      {cell.replaced !== null && <p className="text-xs text-muted-foreground">{pnlCopy.cellReplaced(formatExact(cell.replaced))}</p>}
      <div className="space-y-1.5">
        <Label htmlFor="pnl-cell-amount">{pnlCopy.cellAmount}</Label>
        <Input id="pnl-cell-amount" dir="ltr" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <p className="text-xs text-muted-foreground">{pnlCopy.cellAmountHint(formatExact(cell.ledger))}</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pnl-cell-note">{pnlCopy.cellNote}</Label>
        <Input id="pnl-cell-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={save.isPending}>
          {pnlCopy.cellSave}
        </Button>
        {(cell.mark === "missing" || cell.mark === "jump") && (
          <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => submit({ amount: "", note, checked: true })}>
            {pnlCopy.cellCheck}
          </Button>
        )}
        {(isManual || cell.mark === "checked") && (
          <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={clear}>
            {isManual ? pnlCopy.cellClear : pnlCopy.cellUncheck}
          </Button>
        )}
      </div>
    </form>
  );
}
