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
  /** Saved: nothing is left to do here. */
  onDone: () => void;
}

const typed = (amount: string): string => amount.replace(/[,₪\s]/g, "");

/** Reut's say on one amount: a number of her own, OK or not OK, and a note. */
export function CellEditor({ companyId, accountKey, month, cell, sign, onDone }: CellEditorProps) {
  const isManual = cell.mark === "manual";
  const savedAmount = isManual ? String(cell.amount) : "";
  const [amount, setAmount] = useState(savedAmount);
  const [note, setNote] = useState(cell.note ?? "");
  const save = useSavePnlCell(companyId);

  const isChanged = typed(amount) !== savedAmount || note.trim() !== (cell.note ?? "");
  const isFlagged = cell.mark === "missing" || cell.mark === "jump";
  const submit = (change: { amount: string; checked: boolean; problem?: boolean; note: string }) => {
    const amountText = typed(change.amount);
    const parsed = pnlCellSchema.safeParse({
      accountKey,
      month,
      manualAmount: amountText === "" ? null : sign * Number(amountText) + 0,
      checked: change.checked,
      problem: change.problem ?? false,
      note: change.note,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }
    // The promise, not mutate's callbacks: the reload after a save replaces this form, and those would not run.
    save.mutateAsync(parsed.data).then(
      () => {
        toast.success(pnlCopy.saved);
        onDone();
      },
      (err: Error) => toast.error(err.message)
    );
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit({ amount, note, checked: cell.mark === "checked", problem: typed(amount) === "" && cell.mark === "problem" });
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
        <Button type="submit" size="sm" disabled={save.isPending || !isChanged}>
          {pnlCopy.cellSave}
        </Button>
        {(isFlagged || cell.mark === "problem") && (
          <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => submit({ amount: "", note, checked: true })}>
            {pnlCopy.cellCheck}
          </Button>
        )}
        {isFlagged && (
          <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => submit({ amount: "", note, checked: false, problem: true })}>
            {pnlCopy.markProblem}
          </Button>
        )}
        {(isManual || cell.mark === "checked" || cell.mark === "problem") && (
          <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={clear}>
            {isManual ? pnlCopy.cellClear : pnlCopy.cellUncheck}
          </Button>
        )}
      </div>
    </form>
  );
}
