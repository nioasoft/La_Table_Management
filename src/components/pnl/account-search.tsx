"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PnlReport } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import { searchAccounts, type AccountMatch } from "@/lib/pnl/search-accounts";

const SHOWN = 8;

/** Finds an account in the report by name, also inside folded sections, and opens its ledger. Enter opens the first one. */
export function AccountSearch({ report, onPick }: { report: PnlReport; onPick: (match: AccountMatch) => void }) {
  const [query, setQuery] = useState("");
  const matches = searchAccounts(report, query);
  const choose = (match: AccountMatch) => {
    setQuery("");
    onPick(match);
  };
  return (
    <form
      role="search"
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (matches.length > 0) choose(matches[0]);
      }}
    >
      <Input
        dir="rtl"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={pnlCopy.searchAccounts}
        aria-label={pnlCopy.searchAccounts}
        className="max-w-xs"
      />
      <div role="status">
        {query.trim() !== "" && matches.length === 0 && <p className="text-sm text-muted-foreground">{pnlCopy.searchNotInReport}</p>}
        {matches.length > 0 && (
          <ul className="flex flex-wrap items-center gap-2">
            {matches.slice(0, SHOWN).map((match) => (
              <li key={match.accountKey}>
                <Button type="button" size="sm" variant="outline" onClick={() => choose(match)}>
                  <bdi>{match.name}</bdi>
                  <span className="font-normal text-muted-foreground">{match.sectionName}</span>
                </Button>
              </li>
            ))}
            {matches.length > SHOWN && <li className="text-sm text-muted-foreground">{pnlCopy.moreAccounts(matches.length - SHOWN)}</li>}
          </ul>
        )}
      </div>
    </form>
  );
}
