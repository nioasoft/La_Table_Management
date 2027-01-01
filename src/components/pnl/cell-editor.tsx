"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AccountCell } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import { AMOUNT_MODES, manualAmountOf, typedAmount, type AmountMode } from "@/lib/pnl/manual-amount";
import { formatExact } from "@/lib/pnl/format";
import { cn } from "@/lib/utils";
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

/** Reut's say on one amount: a number of her own, OK or not OK, and a note. */
export function CellEditor({ companyId, accountKey, month, cell, sign, onDone }: CellEditorProps) {
  const isManual = cell.mark === "manual";
  const savedAmount = isManual ? String(cell.amount) : "";
  const [amount, setAmount] = useState(savedAmount);
  const [mode, setMode] = useState<AmountMode>("final");
  const [note, setNote] = useState(cell.note ?? "");
  const save = useSavePnlCell(companyId);

  const result = manualAmountOf(mode, amount, cell.ledger);
  const chooseMode = (next: AmountMode) => {
    // The saved amount is a final one; left in the field, it would be added on top of the ledger.
    if (mode === "final" && typedAmount(amount) === savedAmount) setAmount("");
    if (next === "final" && amount === "") setAmount(savedAmount);
    setMode(next);
  };
  const typeAmount = (text: string) => {
    if (mode === "final" && text.startsWith("+")) {
      setMode("add");
      setAmount(text.slice(1));
    } else setAmount(text);
  };
  const isChanged = (mode === "final" ? typedAmount(amount) !== savedAmount : result !== null) || note.trim() !== (cell.note ?? "");
  const isFlagged = cell.mark === "missing" || cell.mark === "jump" || cell.mark === "offRent";
  const { rent } = cell;
  const fillRent = (expected: number) => {
    setMode("final");
    setAmount(String(expected));
    if (note.trim() === "") setNote(pnlCopy.rentUsedNote);
  };
  const submit = (change: { amount: number | null; checked: boolean; problem?: boolean; note: string }) => {
    const parsed = pnlCellSchema.safeParse({
      accountKey,
      month,
      manualAmount: change.amount === null ? null : sign * change.amount + 0,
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
    submit({ amount: result ?? (mode === "final" || !isManual ? null : cell.amount), note, checked: cell.mark === "checked", problem: result === null && cell.mark === "problem" });
  };
  const clear = () => {
    setAmount("");
    submit({ amount: null, note, checked: false });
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
        <div role="group" aria-label={pnlCopy.amountModeLabel} className="flex rounded-md border p-0.5">
          {AMOUNT_MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => chooseMode(m)}
              className={cn("flex-1 rounded px-2 py-1 text-xs focus-visible:outline-2 focus-visible:outline-ring", mode === m ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
            >
              {pnlCopy.amountModes[m]}
            </button>
          ))}
        </div>
        <Input id="pnl-cell-amount" dir="ltr" inputMode="decimal" value={amount} onChange={(e) => typeAmount(e.target.value)} />
        {mode !== "final" && result !== null && !Number.isNaN(result) && (
          <p className="text-sm font-medium" aria-live="polite">
            {pnlCopy.cellResult(formatExact(result))}
          </p>
        )}
        <p className="text-xs text-muted-foreground">{pnlCopy.cellAmountHint(formatExact(cell.ledger))}</p>
        {rent && rent.expected !== cell.ledger && (
          <Button type="button" size="sm" variant="link" className="h-auto p-0" onClick={() => fillRent(rent.expected)}>
            {pnlCopy.rentUse}
          </Button>
        )}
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
          <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => submit({ amount: null, note, checked: true })}>
            {pnlCopy.cellCheck}
          </Button>
        )}
        {isFlagged && (
          <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => submit({ amount: null, note, checked: false, problem: true })}>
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
