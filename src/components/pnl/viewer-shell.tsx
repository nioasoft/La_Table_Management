"use client";

import { LogOut } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { he } from "@/lib/translations/he";

/** The page around a view-only user's reports: no menu, because there is nowhere else for them to go. */
export function ViewerShell({ userName, onSignOut, children }: { userName?: string; onSignOut: () => void; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3 sm:px-6">
        <span dir="ltr" className="font-semibold">
          {he.common.brandName}
        </span>
        <div className="flex items-center gap-3 text-sm">
          <bdi className="hidden text-muted-foreground sm:inline">{userName}</bdi>
          <Button type="button" variant="outline" size="sm" onClick={onSignOut}>
            <LogOut aria-hidden="true" />
            {he.auth.pendingApproval.signOut}
          </Button>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
