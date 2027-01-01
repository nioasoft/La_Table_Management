"use client";

import { Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PnlSettings } from "@/data-access/pnl";
import { sectionResolver } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import { addMonths, monthLabel } from "@/lib/pnl/months";
import { RENT_PART_KINDS, type RentPart, type RentRule } from "@/lib/pnl/rent";
import { emptyPart, partOf, typedPart, type TypedPart } from "@/lib/pnl/rent-form";
import { termsText } from "@/lib/pnl/rent-text";
import type { PnlSettingsPatch } from "@/schemas/pnl";

/** The section whose accounts can have a lease. */
const RENT_SECTION = "rent";
/** A lease can be entered before it starts, and for the two years the report compares. */
const MONTHS_AHEAD = 12;
const MONTHS_OFFERED = 48;

interface RentCardProps {
  settings: PnlSettings;
  /** The last full month. */
  defaultMonth: string;
  saving: boolean;
  onSave: (patch: PnlSettingsPatch) => Promise<boolean>;
}

interface Option {
  value: string;
  label: string;
}

/** The accounts a lease can be about, and the income its percent can be taken from. */
function useAccountOptions(settings: PnlSettings) {
  const sectionOf = sectionResolver({
    sections: settings.sections,
    sortCodeSections: new Map(settings.sortCodes.flatMap((c) => (c.sectionId === null ? [] : [[c.sortCode, c.sectionId] as const]))),
  });
  const optionsOf = (test: (section: { id: string; kind: string }) => boolean): Option[] =>
    settings.accounts.filter((a) => test(sectionOf(a))).map((a) => ({ value: a.accountKey, label: a.displayName ?? a.name }));
  return { rent: optionsOf((s) => s.id === RENT_SECTION), income: optionsOf((s) => s.kind === "revenue") };
}

interface PartFieldsProps {
  id: string;
  index: number;
  part: TypedPart;
  income: readonly Option[];
  onChange: (part: TypedPart) => void;
  /** Absent for the only part. */
  onRemove?: () => void;
}

function PartFields({ id, index, part, income, onChange, onRemove }: PartFieldsProps) {
  const { kind } = part;
  return (
    <fieldset className="flex flex-wrap items-end gap-3 rounded-md border p-3">
      <legend className="sr-only">{pnlCopy.rentPart(index + 1)}</legend>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-kind`}>{pnlCopy.rentKind}</Label>
        <Select dir="rtl" value={kind} onValueChange={(k) => onChange({ ...part, kind: k as RentPart["kind"] })}>
          <SelectTrigger id={`${id}-kind`} className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RENT_PART_KINDS.map((k) => (
              <SelectItem key={k} value={k}>
                {pnlCopy.rentKinds[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {kind !== "percent" && (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-amount`}>{pnlCopy.rentAmounts[kind]}</Label>
          <Input
            id={`${id}-amount`}
            dir="ltr"
            inputMode="decimal"
            value={part.amount}
            onChange={(e) => onChange({ ...part, amount: e.target.value })}
            className="w-36"
          />
        </div>
      )}
      {kind !== "fixed" && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-percent`}>{pnlCopy.rentShare}</Label>
            <Input
              id={`${id}-percent`}
              dir="ltr"
              inputMode="decimal"
              value={part.percent}
              onChange={(e) => onChange({ ...part, percent: e.target.value })}
              className="w-20"
            />
          </div>
          <div className="w-72 max-w-full space-y-1.5">
            <p className="text-sm font-medium leading-none">{pnlCopy.rentBase}</p>
            <MultiSelect
              options={[...income]}
              selected={part.base}
              onChange={(base) => onChange({ ...part, base })}
              placeholder={pnlCopy.rentAllIncome}
              searchPlaceholder={pnlCopy.rentSearchIncome}
              emptyText={pnlCopy.searchEmpty}
            />
          </div>
        </>
      )}
      {onRemove && (
        <Button type="button" variant="ghost" size="icon" aria-label={pnlCopy.rentRemovePart(index + 1)} onClick={onRemove}>
          <X aria-hidden="true" />
        </Button>
      )}
    </fieldset>
  );
}

interface RentFormProps extends Pick<RentCardProps, "defaultMonth" | "saving" | "onSave"> {
  /** null = a new one. Its account and month name it, so they stay as they are. */
  rule: RentRule | null;
  rules: readonly RentRule[];
  options: ReturnType<typeof useAccountOptions>;
  onClose: () => void;
}

function RentForm({ rule, rules, options, defaultMonth, saving, onSave, onClose }: RentFormProps) {
  const [accountKey, setAccountKey] = useState(rule?.accountKey ?? (options.rent.length === 1 ? options.rent[0].value : ""));
  // From January, so the year so far can be compared too.
  const [fromMonth, setFromMonth] = useState(rule?.fromMonth ?? `${defaultMonth.slice(0, 4)}-01`);
  const [parts, setParts] = useState<TypedPart[]>(rule?.parts.map(typedPart) ?? [emptyPart()]);
  const [fillMissing, setFillMissing] = useState(rule?.fillMissing ?? false);
  const offered = Array.from({ length: MONTHS_OFFERED }, (_, i) => addMonths(defaultMonth, MONTHS_AHEAD - i));
  const months = offered.includes(fromMonth) ? offered : [...offered, fromMonth];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!accountKey) return void toast.error(pnlCopy.rentChooseAccount);
    if (!rule && rules.some((r) => r.accountKey === accountKey && r.fromMonth === fromMonth)) return void toast.error(pnlCopy.rentExists);
    const typed = parts.map(partOf);
    if (typed.some((p) => p === null)) return void toast.error(pnlCopy.rentBadPart);
    if (await onSave({ accountKey, fromMonth, parts: typed.flatMap((p) => p ?? []), fillMissing })) onClose();
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-md border bg-muted/40 p-4">
      <div className="flex flex-wrap gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="rent-account">{pnlCopy.rentAccount}</Label>
          <Select dir="rtl" value={accountKey} onValueChange={setAccountKey} disabled={rule !== null}>
            <SelectTrigger id="rent-account" className="w-72 max-w-full">
              <SelectValue placeholder={pnlCopy.rentChooseAccount} />
            </SelectTrigger>
            <SelectContent>
              {(rule && !options.rent.some((o) => o.value === rule.accountKey) ? [...options.rent, { value: rule.accountKey, label: rule.accountKey }] : options.rent).map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rent-from">{pnlCopy.rentFrom}</Label>
          <Select dir="rtl" value={fromMonth} onValueChange={setFromMonth} disabled={rule !== null}>
            <SelectTrigger id="rent-from" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {months.map((m) => (
                <SelectItem key={m} value={m}>
                  {monthLabel(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{pnlCopy.rentFromHint}</p>
      <div className="space-y-2">
        {parts.map((part, i) => (
          <PartFields
            key={i}
            id={`rent-part-${i}`}
            index={i}
            part={part}
            income={options.income}
            onChange={(next) => setParts(parts.map((p, j) => (j === i ? next : p)))}
            onRemove={parts.length > 1 ? () => setParts(parts.filter((_, j) => j !== i)) : undefined}
          />
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={() => setParts([...parts, emptyPart()])}>
            <Plus aria-hidden="true" />
            {pnlCopy.rentAddPart}
          </Button>
          <p className="text-xs text-muted-foreground">{pnlCopy.rentAddPartHint}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="rent-fill" checked={fillMissing} onCheckedChange={(on) => setFillMissing(on === true)} />
        <Label htmlFor="rent-fill" className="font-normal">
          {pnlCopy.rentFill}
        </Label>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          {pnlCopy.rentSave}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onClose}>
          {pnlCopy.cancel}
        </Button>
      </div>
    </form>
  );
}

const ruleId = (rule: RentRule): string => `${rule.fromMonth} ${rule.accountKey}`;

/** What each restaurant's lease says its rent should come to. The report compares every month with it. */
export function RentCard({ settings, defaultMonth, saving, onSave }: RentCardProps) {
  /** "new", or the id of the edited rule. */
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<RentRule | null>(null);
  const options = useAccountOptions(settings);
  const nameOf = new Map(settings.accounts.map((a) => [a.accountKey, a.displayName ?? a.name]));
  const { rentRules } = settings;
  const form = (rule: RentRule | null) => (
    <RentForm rule={rule} rules={rentRules} options={options} defaultMonth={defaultMonth} saving={saving} onSave={onSave} onClose={() => setEditing(null)} />
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{pnlCopy.rentTitle}</CardTitle>
        <CardDescription>{pnlCopy.rentHint}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {rentRules.length === 0 && editing === null && <p className="text-sm text-muted-foreground">{pnlCopy.rentNone}</p>}
        <ul className="space-y-3">
          {rentRules.map((rule) =>
            editing === ruleId(rule) ? (
              <li key={ruleId(rule)}>{form(rule)}</li>
            ) : (
              <li key={ruleId(rule)} className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">
                    <bdi>{nameOf.get(rule.accountKey) ?? rule.accountKey}</bdi>, {pnlCopy.rentFromMonth(monthLabel(rule.fromMonth))}
                  </p>
                  <p>{termsText(rule.parts.map((p) => ({ ...p, baseNames: p.kind === "fixed" ? null : (p.base?.map((k) => nameOf.get(k) ?? k) ?? null) })))}</p>
                  {rule.fillMissing && <p className="text-xs text-muted-foreground">{pnlCopy.rentFillOn}</p>}
                </div>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setEditing(ruleId(rule))}>
                    {pnlCopy.rentEdit}
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setRemoving(rule)}>
                    {pnlCopy.rentRemove}
                  </Button>
                </div>
              </li>
            )
          )}
        </ul>
        {editing === "new" ? (
          form(null)
        ) : (
          <Button type="button" size="sm" onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" />
            {pnlCopy.rentAdd}
          </Button>
        )}
      </CardContent>
      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-start">{pnlCopy.rentRemoveTitle}</AlertDialogTitle>
            <AlertDialogDescription className="text-start">{pnlCopy.rentRemoveHint}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{pnlCopy.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => removing && void onSave({ accountKey: removing.accountKey, fromMonth: removing.fromMonth, parts: null, fillMissing: false })}
            >
              {pnlCopy.rentRemove}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
