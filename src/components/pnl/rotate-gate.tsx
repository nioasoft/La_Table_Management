"use client";

import { RotateCwSquare } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";

import { pnlCopy } from "@/lib/pnl/copy";

/** A phone held upright. The touch part leaves out a narrow window on a computer, which nobody can turn. */
const UPRIGHT_PHONE = "(orientation: portrait) and (max-width: 640px) and (pointer: coarse)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(UPRIGHT_PHONE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** The report's columns do not fit an upright phone, so there it asks to turn the phone and shows the report only then. */
export function RotateGate({ children }: { children: ReactNode }) {
  const isUpright = useSyncExternalStore(subscribe, () => window.matchMedia(UPRIGHT_PHONE).matches, () => false);
  if (!isUpright) return children;
  return (
    <div role="status" className="flex flex-col items-center gap-3 rounded-lg border px-6 py-12 text-center">
      <RotateCwSquare className="size-12 text-muted-foreground" aria-hidden="true" />
      <p className="text-lg font-medium">{pnlCopy.rotateTitle}</p>
      <p className="text-sm text-muted-foreground">{pnlCopy.rotateHint}</p>
    </div>
  );
}
