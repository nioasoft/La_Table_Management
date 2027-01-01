"use client";

import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { agingCopy } from "@/lib/agings/copy";

interface SearchBoxProps {
  value: string;
  onChange: (value: string) => void;
  shown: number;
  total: number;
}

export function SearchBox({ value, onChange, shown, total }: SearchBoxProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative w-full max-w-sm">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          aria-label={agingCopy.search}
          placeholder={agingCopy.search}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="ps-9"
        />
      </div>
      {value.trim() && <p className="text-sm text-muted-foreground">{agingCopy.searchCount(shown, total)}</p>}
    </div>
  );
}

/** Hebrew gershayim and ASCII quotes are the same letter to whoever is searching. */
export function matchesSearch(query: string, ...texts: ReadonlyArray<string | null>): boolean {
  const clean = (t: string) => t.replace(/["'״׳]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  return clean(texts.filter(Boolean).join(" | ")).includes(clean(query));
}
