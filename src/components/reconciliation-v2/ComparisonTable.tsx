"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { matchesSearch } from "@/lib/text-search";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ComparisonRow } from "./ComparisonRow";
import type { ReconciliationComparisonWithDetails } from "@/types/reconciliation-v2";

interface ComparisonTableProps {
  comparisons: ReconciliationComparisonWithDetails[];
  onApprove?: (comparisonId: string) => void;
  onSendToReview?: (comparisonId: string) => void;
  onRefresh?: (comparisonId: string) => void;
  onUndoApproval?: (comparisonId: string) => void;
  isUpdating?: boolean;
  /** Comparison id currently being refreshed, so only that row spins. */
  refreshingComparisonId?: string | null;
}

export function ComparisonTable({
  comparisons,
  onApprove,
  onSendToReview,
  onRefresh,
  onUndoApproval,
  isUpdating,
  refreshingComparisonId,
}: ComparisonTableProps) {
  const [search, setSearch] = useState("");

  if (comparisons.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        אין השוואות לתצוגה
      </div>
    );
  }

  const visible = comparisons.filter((c) => matchesSearch([c.franchiseeName, c.brandName], search));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-[260px]">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="חיפוש זכיין או מותג"
            aria-label="חיפוש זכיין או מותג"
            className="h-9 ps-9"
          />
        </div>
        {search.trim() && (
          <span className="text-sm text-muted-foreground">
            מוצגות {visible.length} מתוך {comparisons.length} שורות
          </span>
        )}
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[200px]">זכיין</TableHead>
              <TableHead className="w-[120px]">סכום ספק</TableHead>
              <TableHead className="w-[120px]">סכום זכיין</TableHead>
              <TableHead className="w-[120px]">הפרש</TableHead>
              <TableHead className="w-[120px]">סטטוס</TableHead>
              <TableHead className="w-[180px]">פעולות</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  לא נמצאו זכיינים עבור &quot;{search.trim()}&quot;
                </TableCell>
              </TableRow>
            )}
            {visible.map((comparison) => (
              <ComparisonRow
                key={comparison.id}
                comparison={comparison}
                onApprove={onApprove}
                onSendToReview={onSendToReview}
                onRefresh={onRefresh}
                onUndoApproval={onUndoApproval}
                isUpdating={isUpdating}
                isRefreshing={refreshingComparisonId === comparison.id}
              />
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
