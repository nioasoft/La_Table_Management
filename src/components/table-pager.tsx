"use client";

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { calculatePagination, paginateData } from "@/lib/report-utils";

export const TABLE_PAGE_SIZE = 50;

/**
 * Rows of one page. An out-of-range page falls back to the nearest existing one,
 * so a list that shrinks (delete, edit, stale link) never shows an empty page.
 */
export function getTablePage<T>(rows: T[], requestedPage: number, pageSize = TABLE_PAGE_SIZE) {
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage) || 1), totalPages);
  const { showingFrom, showingTo } = calculatePagination({ page, pageSize, total: rows.length });
  return {
    rows: paginateData(rows, page, pageSize),
    page,
    totalPages,
    showingFrom,
    showingTo,
    total: rows.length,
  };
}

interface TablePagerProps {
  page: number;
  totalPages: number;
  showingFrom: number;
  showingTo: number;
  total: number;
  onPageChange: (page: number) => void;
}

/** Page navigation under a long table. Renders nothing when everything fits on one page. */
export function TablePager({ page, totalPages, showingFrom, showingTo, total, onPageChange }: TablePagerProps) {
  if (totalPages <= 1) return null;

  const isFirst = page === 1;
  const isLast = page === totalPages;
  return (
    <div className="flex items-center justify-between gap-4 flex-wrap pt-4" dir="rtl">
      <span className="text-sm text-muted-foreground">
        מציג {showingFrom} עד {showingTo} מתוך {total} רשומות
      </span>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => onPageChange(1)} disabled={isFirst} aria-label="עמוד ראשון">
          <ChevronsRight className="h-4 w-4" />
        </Button>
        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => onPageChange(page - 1)} disabled={isFirst} aria-label="עמוד קודם">
          <ChevronRight className="h-4 w-4" />
        </Button>
        <span className="text-sm px-2">
          עמוד {page} מתוך {totalPages}
        </span>
        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => onPageChange(page + 1)} disabled={isLast} aria-label="עמוד הבא">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => onPageChange(totalPages)} disabled={isLast} aria-label="עמוד אחרון">
          <ChevronsLeft className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
