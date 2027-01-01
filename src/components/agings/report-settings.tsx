"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { agingCopy } from "@/lib/agings/copy";
import type { EffectiveReportSettings } from "@/lib/agings/overview";
import { SUPPLIER_RULES, type AgingReportKind, type SupplierRule } from "@/lib/agings/types";
import { usePatchAgingSettings } from "@/queries/agings";

import { SendingSwitch } from "./sending-switch";

const t = agingCopy.settings;

interface ReportSettingsProps {
  kind: AgingReportKind;
  settings: EffectiveReportSettings;
  isSuperUser: boolean;
}

/** When the internal report goes out and to whom; for suppliers also when an invoice counts as late. */
export function ReportSettings({ kind, settings, isSuperUser }: ReportSettingsProps) {
  const patch = usePatchAgingSettings(kind);
  const [to, setTo] = useState(settings.to.join(", "));
  const [cc, setCc] = useState(settings.cc.join(", "));
  const [weekday, setWeekday] = useState(String(settings.weekday));
  const [rule, setRule] = useState<SupplierRule>(settings.supplierRule);
  const [paymentDay, setPaymentDay] = useState(String(settings.supplierPaymentDay));
  const onError = (err: Error) => toast.error(err.message || agingCopy.updateFailed);

  const save = (e: FormEvent) => {
    e.preventDefault();
    patch.mutate(
      {
        reportCc: cc,
        weekday: Number(weekday),
        ...(kind === "intercompany" ? { reportTo: to } : { supplierRule: rule, supplierPaymentDay: Number(paymentDay) }),
      },
      { onSuccess: () => toast.success(agingCopy.saved), onError }
    );
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-lg">{t.title}</CardTitle>
        {kind === "intercompany" && (
          <SendingSwitch
            on={settings.sendingEnabled}
            disabled={!isSuperUser || patch.isPending}
            label={agingCopy.titles.intercompany}
            confirmText={agingCopy.enableConfirm.intercompany()}
            onChange={(sendingEnabled) => patch.mutate({ sendingEnabled }, { onError })}
          />
        )}
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
          {kind === "intercompany" && (
            <div className="space-y-2">
              <Label htmlFor="aging-to">{t.to}</Label>
              <Input id="aging-to" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} />
              <p className="text-xs text-muted-foreground">{t.toHint}</p>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="aging-cc">{t.cc}</Label>
            <Input id="aging-cc" dir="ltr" value={cc} onChange={(e) => setCc(e.target.value)} />
            <p className="text-xs text-muted-foreground">{kind === "suppliers" ? t.ccHint : t.toHint}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="aging-weekday">{t.weekday}</Label>
            <Select dir="rtl" value={weekday} onValueChange={setWeekday}>
              <SelectTrigger id="aging-weekday">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {t.weekdays.map((day, i) => (
                  <SelectItem key={day} value={String(i)}>
                    {day}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {kind === "suppliers" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="aging-rule">{t.rule}</Label>
                <Select dir="rtl" value={rule} onValueChange={(v) => setRule(v as SupplierRule)}>
                  <SelectTrigger id="aging-rule">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPLIER_RULES.map((r) => (
                      <SelectItem key={r} value={r}>
                        {agingCopy.suppliers.ruleName[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{agingCopy.suppliers.ruleHint(rule, Number(paymentDay))}</p>
              </div>
              {rule === "after_payment_day" && (
                <div className="space-y-2">
                  <Label htmlFor="aging-payment-day">{t.paymentDay}</Label>
                  <Input
                    id="aging-payment-day"
                    type="number"
                    min={1}
                    max={28}
                    required
                    value={paymentDay}
                    onChange={(e) => setPaymentDay(e.target.value)}
                  />
                </div>
              )}
            </>
          )}
          <div className="md:col-span-2 xl:col-span-4">
            <Button type="submit" disabled={patch.isPending}>
              {agingCopy.save}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
