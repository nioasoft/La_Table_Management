"use client";

import { Button } from "@/components/ui/button";
import { StatusBadge } from "./StatusBadge";
import { ComparisonNotes } from "./ComparisonNotes";
import { cn } from "@/lib/utils";
import { Check, AlertTriangle, ExternalLink, RefreshCw, Undo2 } from "lucide-react";
import { he } from "@/lib/translations/he";
import type { ReconciliationComparisonWithDetails } from "@/types/reconciliation-v2";
import { RECONCILIATION_THRESHOLD } from "@/types/reconciliation-v2";

interface ComparisonRowProps {
  comparison: ReconciliationComparisonWithDetails;
  onApprove?: (comparisonId: string) => void;
  onSendToReview?: (comparisonId: string) => void;
  onRefresh?: (comparisonId: string) => void;
  /** Omit when the session can no longer change (archived, or its file was decided). */
  onUndoApproval?: (comparisonId: string) => void;
  isUpdating?: boolean;
  isRefreshing?: boolean;
}

function formatCurrency(amount: string | number | null): string {
  if (amount === null) return "₪0";
  const num = typeof amount === "string" ? parseFloat(amount) : amount;
  return new Intl.NumberFormat("he-IL", {
    style: "currency",
    currency: "ILS",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}

/** "2026-03-09" → "9.3.2026", without going through Date and its time zones. */
function formatDate(date: string): string {
  return date.split("-").reverse().map(Number).join(".");
}

export function ComparisonRow({
  comparison,
  onApprove,
  onSendToReview,
  onRefresh,
  onUndoApproval,
  isUpdating,
  isRefreshing,
}: ComparisonRowProps) {
  const absoluteDiff = parseFloat(comparison.absoluteDifference || "0");
  const supplierAmt = parseFloat(String(comparison.supplierAmount || "0"));
  const franchiseeAmt = parseFloat(String(comparison.franchiseeAmount || "0"));
  const isZeroZero = supplierAmt === 0 && franchiseeAmt === 0;
  const isWithinThreshold = absoluteDiff <= RECONCILIATION_THRESHOLD;
  const isApproved =
    comparison.status === "auto_approved" ||
    comparison.status === "manually_approved";
  const needsReview = comparison.status === "needs_review";
  const inQueue = comparison.status === "sent_to_review_queue";

  return (
    <tr
      className={cn(
        "border-b transition-colors",
        isZeroZero
          ? "bg-slate-50/70 dark:bg-slate-800/20 text-muted-foreground"
          : isApproved && "bg-green-50/50 dark:bg-green-950/20",
        needsReview && "bg-amber-50/50 dark:bg-amber-950/20",
        inQueue && "bg-blue-50/50 dark:bg-blue-950/20"
      )}
    >
      {/* Franchisee Name */}
      <td className="px-4 py-3">
        <div className="flex flex-col">
          <span className="font-medium">{comparison.franchiseeName}</span>
          <span className="text-xs text-muted-foreground">
            {comparison.brandName || "-"}
          </span>
          {comparison.bkmvFileId && (
            <a
              href={`/admin/bkmvdata/review/${comparison.bkmvFileId}`}
              target="_blank"
              rel="noopener noreferrer"
              title={he.reconciliationV2.openBkmvHint}
              className="mt-1 inline-flex w-fit items-center gap-1 text-xs text-primary hover:underline"
            >
              <ExternalLink className="h-3 w-3" aria-hidden />
              {he.reconciliationV2.openBkmv}
            </a>
          )}
        </div>
      </td>

      {/* Supplier Amount */}
      <td className="px-4 py-3 text-start font-mono">
        {formatCurrency(comparison.supplierAmount)}
      </td>

      {/* Franchisee Amount */}
      <td className="px-4 py-3 text-start font-mono">
        {formatCurrency(comparison.franchiseeAmount)}
      </td>

      {/* Difference */}
      <td
        className={cn(
          "px-4 py-3 text-start font-mono font-medium",
          isZeroZero
            ? "text-muted-foreground"
            : isWithinThreshold ? "text-green-600" : "text-red-600"
        )}
      >
        {formatCurrency(comparison.difference)}
        {comparison.bankCredits.length > 0 && (
          <div
            title={he.reconciliationV2.bankCreditHint}
            className="mt-1 max-w-[200px] whitespace-normal font-sans text-xs font-normal text-amber-700 dark:text-amber-400"
          >
            {he.reconciliationV2.bankCredit}
            {comparison.bankCredits.map((credit, i) => (
              <span key={i} className="block">
                {formatCurrency(credit.amount)} · {formatDate(credit.date)}
              </span>
            ))}
          </div>
        )}
      </td>

      {/* Status */}
      <td className="px-4 py-3">
        <StatusBadge status={comparison.status} />
      </td>

      {/* Actions */}
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          {needsReview && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onApprove?.(comparison.id)}
                disabled={isUpdating}
                className="h-8"
              >
                <Check className="h-4 w-4 me-1" />
                אישור
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onSendToReview?.(comparison.id)}
                disabled={isUpdating}
                className="h-8"
              >
                <AlertTriangle className="h-4 w-4 me-1" />
                לבדיקה
              </Button>
            </>
          )}
          {isApproved && (
            <span className={cn(
              "text-sm flex items-center gap-1",
              isZeroZero ? "text-muted-foreground" : "text-green-600"
            )}>
              <Check className="h-4 w-4" />
              {isZeroZero ? "ללא נתונים" : "מאושר"}
            </span>
          )}
          {comparison.status === "manually_approved" && onUndoApproval && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onUndoApproval(comparison.id)}
              disabled={isUpdating}
              className="h-8"
              title={he.reconciliationV2.undoApprovalHint}
            >
              <Undo2 className="h-4 w-4 me-1" />
              {he.reconciliationV2.undoApproval}
            </Button>
          )}
          {inQueue && (
            <span className="text-sm text-blue-600">בתור בדיקה</span>
          )}
          {onRefresh && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onRefresh(comparison.id)}
              disabled={isRefreshing || isUpdating}
              className="h-8 w-8 p-0"
              title="רענן נתוני זכיין מקבצי BKMV"
              aria-label="רענן נתוני זכיין"
            >
              <RefreshCw
                className={cn("h-4 w-4", isRefreshing && "animate-spin")}
              />
            </Button>
          )}
          <ComparisonNotes
            comparisonId={comparison.id}
            sessionId={comparison.sessionId}
            notes={comparison.notes}
          />
        </div>
      </td>
    </tr>
  );
}
