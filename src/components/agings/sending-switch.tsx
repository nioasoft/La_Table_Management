"use client";

import { useState } from "react";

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
import { Switch } from "@/components/ui/switch";
import { agingCopy } from "@/lib/agings/copy";

interface SendingSwitchProps {
  on: boolean;
  disabled: boolean;
  label: string;
  /** What switching on means, shown before it happens. */
  confirmText: string;
  onChange: (on: boolean) => void;
}

/** Switching on sends real email, so it asks first. Switching off does not. */
export function SendingSwitch({ on, disabled, label, confirmText, onChange }: SendingSwitchProps) {
  const [asking, setAsking] = useState(false);
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className={on ? "text-green-700 dark:text-green-400" : "text-muted-foreground"}>
        {on ? agingCopy.sendingOn : agingCopy.sendingOff}
      </span>
      <Switch
        dir="ltr"
        checked={on}
        disabled={disabled}
        onCheckedChange={(next) => (next ? setAsking(true) : onChange(false))}
        aria-label={`${agingCopy.sendingOn}: ${label}`}
      />
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>{agingCopy.enable}</AlertDialogTitle>
            <AlertDialogDescription>{confirmText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{agingCopy.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => onChange(true)}>{agingCopy.enable}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
