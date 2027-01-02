"use client";

import { useState, type ReactNode } from "react";

import { Select, SelectContent, SelectTrigger, SelectValue } from "@/components/ui/select";

interface DeferredSelectProps {
  placeholder: string;
  triggerClassName?: string;
  onValueChange: (value: string) => void;
  /** Renders the <SelectItem>s. Not called until the select is focused or opened. */
  children: () => ReactNode;
}

/**
 * Select for long tables where every row offers the same long list. Radix builds all
 * the options of a closed select too; here they are built on first focus or open.
 * They stay from then on: type-to-pick on a closed select and the name of the picked
 * option both read them.
 */
export function DeferredSelect({ placeholder, triggerClassName, onValueChange, children }: DeferredSelectProps) {
  const [hasOptions, setHasOptions] = useState(false);

  return (
    <Select onValueChange={onValueChange} onOpenChange={() => setHasOptions(true)}>
      <SelectTrigger className={triggerClassName} onFocus={() => setHasOptions(true)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-[300px]">{hasOptions && children()}</SelectContent>
    </Select>
  );
}
