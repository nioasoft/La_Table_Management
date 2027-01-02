"use client";

import { useState, useCallback, useEffect, useMemo, useRef, startTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { FranchiseeCombobox } from "@/components/franchisee-combobox";
import { TablePager } from "@/components/table-pager";
import { HashavshevetSendButton } from "@/components/hashavshevet/send-button";
import {
  ALLOCATION_NUMBER_THRESHOLD,
  isAllocationNumberMissing,
} from "@/lib/allocation-number";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Receipt,
  Loader2,
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ChevronRight,
  ChevronLeft,
  ChevronsUpDown,
  Check,
  X,
  FileText,
  Mail,
  UserCog,
  MessageSquare,
} from "lucide-react";
import { useTablePage } from "@/hooks/use-table-page";
import {
  VERIFICATION_STATUS_LABELS,
  filterInvoiceRows,
  getInvoiceRowSearchText,
} from "@/lib/invoice-row-search";
import { useClients } from "@/queries/clients";
import { useFranchisees } from "@/queries/franchisees";
import {
  useInvoiceVerificationFlat,
  commissionInvoiceKeys,
} from "@/queries/commission-invoices";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

// ─────────────────────────────────────────────────────────────────────────────

const MONTHS = [
  "ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני",
  "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר",
];

function getRowKey(row: { clientId: string; franchiseeId: string }): string {
  return `${row.clientId}::${row.franchiseeId}`;
}

function formatAmountDetailed(amount: number | null): string {
  if (amount === null || amount === undefined) return "—";
  return new Intl.NumberFormat("he-IL", {
    style: "currency",
    currency: "ILS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function InvoiceSourceBadge({
  source,
}: {
  source: "manual_upload" | "gmail_fetch" | null;
}) {
  if (!source) return null;
  if (source === "gmail_fetch") {
    return (
      <Badge
        variant="outline"
        className="h-5 px-1.5 text-[10px] gap-1 border-blue-300 text-blue-700 dark:text-blue-300"
        title="התקבל אוטומטית מהמייל"
      >
        <Mail className="h-3 w-3" />
        מהמייל
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="h-5 px-1.5 text-[10px] text-muted-foreground"
      title="הועלה ידנית"
    >
      ידני
    </Badge>
  );
}

function InvoiceNoteCell({
  documentId,
  initialNote,
  onOpenChange,
}: {
  documentId: string | null;
  initialNote: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [open, setOpenState] = useState(false);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange(next);
  };
  const [note, setNote] = useState(initialNote ?? "");
  const [draft, setDraft] = useState(initialNote ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Keep local state in sync when the row data refreshes (e.g. after invalidation)
  useEffect(() => {
    setNote(initialNote ?? "");
  }, [initialNote]);

  useEffect(() => {
    if (open) {
      setDraft(note);
      setTimeout(() => textareaRef.current?.focus(), 50);
    }
  }, [open, note]);

  if (!documentId) {
    // No invoice doc → no note slot. Render an empty placeholder so columns align.
    return <span className="text-muted-foreground">—</span>;
  }

  const hasNote = note.trim().length > 0;

  const persist = async (next: string) => {
    setIsSaving(true);
    try {
      const res = await fetch(`/api/clients/documents/${documentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reviewNotes: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error ?? "שגיאה בשמירת ההערה");
        return;
      }
      setNote(next);
      toast.success(next ? "ההערה נשמרה" : "ההערה נמחקה");
      queryClient.invalidateQueries({ queryKey: commissionInvoiceKeys.all });
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "שגיאה בשמירת ההערה");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = () => {
    if (draft.trim() === note.trim()) {
      setOpen(false);
      return;
    }
    void persist(draft.trim());
  };

  const handleClear = () => void persist("");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            "h-7 w-7 p-0 mx-auto",
            hasNote ? "text-blue-600 hover:text-blue-700" : "text-muted-foreground"
          )}
          title={hasNote ? note : "הוסף הערה"}
        >
          <MessageSquare
            className={cn("h-4 w-4", hasNote && "fill-blue-100")}
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3" dir="rtl" align="center">
        <div className="space-y-2">
          <Textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="הערה על החשבונית..."
            className="text-sm min-h-[72px] resize-none"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                handleSave();
              }
            }}
          />
          <div className="flex items-center justify-between gap-1">
            {hasNote ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-destructive hover:text-destructive"
                onClick={handleClear}
                disabled={isSaving}
              >
                <X className="h-3 w-3 me-1" />
                מחק
              </Button>
            ) : (
              <span />
            )}
            <Button
              size="sm"
              className="h-7 text-xs"
              onClick={handleSave}
              disabled={isSaving}
            >
              {isSaving && <Loader2 className="h-3 w-3 me-1 animate-spin" />}
              שמור
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground text-end">
            Ctrl+Enter לשמירה
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function DocumentLink({
  documentId,
  fileName,
  variant = "blue",
}: {
  documentId: string | null;
  fileName?: string | null;
  variant?: "blue" | "emerald";
}) {
  if (!documentId) return null;
  const colorClasses =
    variant === "blue"
      ? "text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950"
      : "text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950";
  return (
    <a
      href={`/api/clients/documents/${documentId}/download`}
      target="_blank"
      rel="noopener noreferrer"
      title={fileName ?? "פתח מסמך"}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        "inline-flex items-center justify-center h-6 w-6 rounded shrink-0",
        colorClasses
      )}
    >
      <FileText className="h-3.5 w-3.5" />
    </a>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

export default function CommissionInvoicesPage() {
  const now = new Date();
  const [periodMonth, setPeriodMonth] = useState(now.getMonth() + 1);
  const [periodYear, setPeriodYear] = useState(now.getFullYear());
  const [selectedFranchiseeId, setSelectedFranchiseeId] = useState<
    string | null
  >(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);

  const { data: clients } = useClients({ active: true });
  // Real franchisees only — "other" rows (דון פדרו) exist for supplier-file
  // matching and have no business in a franchisee filter (Reut, 2026-09-09).
  const { data: filterFranchisees } = useFranchisees();

  const { data: flatRows, isLoading: rowsLoading } = useInvoiceVerificationFlat(
    periodMonth,
    periodYear,
    selectedFranchiseeId
  );

  // Period navigation
  const goToPrevMonth = useCallback(() => {
    if (periodMonth === 1) {
      setPeriodMonth(12);
      setPeriodYear((y) => y - 1);
    } else {
      setPeriodMonth((m) => m - 1);
    }
  }, [periodMonth]);

  const goToNextMonth = useCallback(() => {
    if (periodMonth === 12) {
      setPeriodMonth(1);
      setPeriodYear((y) => y + 1);
    } else {
      setPeriodMonth((m) => m + 1);
    }
  }, [periodMonth]);

  // Per-client franchisee lists, derived once for the reassign dialog.
  const franchiseesByClient = useMemo(() => {
    const map = new Map<string, Array<{ id: string; name: string }>>();
    for (const row of flatRows ?? []) {
      const list = map.get(row.clientId) ?? [];
      if (!list.some((f) => f.id === row.franchiseeId)) {
        list.push({ id: row.franchiseeId, name: row.franchiseeName });
      }
      map.set(row.clientId, list);
    }
    return map;
  }, [flatRows]);

  // Summary totals — computed client-side from the flat rows. "חסר" covers
  // both missing_invoice and missing_report so users see a single actionable
  // count even when the report side is the thing that's missing.
  const totals = useMemo(() => {
    const rows = flatRows ?? [];
    let matched = 0;
    let mismatch = 0;
    let missing = 0;
    let invoices = 0;
    for (const r of rows) {
      if (r.invoiceDocumentId) invoices++;
      if (r.verificationStatus === "matched") matched++;
      else if (r.verificationStatus === "mismatch") mismatch++;
      else missing++;
    }
    return { invoices, matched, mismatch, missing };
  }, [flatRows]);

  // The table shows one page, so the browser's own search misses the other rows.
  // This one covers every row; the cards and the export stay on the whole period.
  const searchTexts = useMemo(() => (flatRows ?? []).map(getInvoiceRowSearchText), [flatRows]);
  const visibleRows = useMemo(
    () => filterInvoiceRows(flatRows ?? [], searchTexts, searchTerm),
    [flatRows, searchTexts, searchTerm]
  );
  const isSearching = searchTerm.trim() !== "";

  // Column sums for the table footer, over the rows of every page. The franchisee
  // filter and the search are respected; a null amount counts as zero.
  const columnTotals = useMemo(() => {
    let reportTotal = 0;
    let invoiceTotal = 0;
    let invoiceExVatTotal = 0;
    let differenceTotal = 0;
    for (const r of visibleRows) {
      reportTotal += r.reportTotalAmount ?? 0;
      invoiceTotal += r.invoiceAmount ?? 0;
      invoiceExVatTotal += r.invoiceAmountExVat ?? 0;
      differenceTotal += r.difference ?? 0;
    }
    return { reportTotal, invoiceTotal, invoiceExVatTotal, differenceTotal };
  }, [visibleRows]);

  // Totals above cover all rows; only the rendering is paged. The row whose note or
  // dialog is open is kept here, so the page follows it when a refetch moves it.
  const pageScope = JSON.stringify([periodYear, periodMonth, selectedFranchiseeId, searchTerm]);
  const [editedRow, setEditedRow] = useState<{ scope: string; editor: string; rowKey: string } | null>(null);
  const { pageRows, pagination } = useTablePage(
    visibleRows,
    pageScope,
    editedRow?.scope === pageScope
      ? visibleRows.findIndex((row) => getRowKey(row) === editedRow.rowKey)
      : -1
  );
  const handlePageChange = (page: number) => {
    setEditedRow(null);
    pagination.onPageChange(page);
  };
  const trackEditor = (rowKey: string, kind: "note" | "franchisee") => (open: boolean) => {
    const editor = `${kind}::${rowKey}`;
    // A transition: opening must not wait for the whole table to render again
    startTransition(() =>
      setEditedRow((current) => {
        if (open) return { scope: pageScope, editor, rowKey };
        // A save that ends late must not release the row opened after it
        return current?.editor === editor ? null : current;
      })
    );
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Receipt className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold">אימות חשבוניות עמלה</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            disabled={totals.invoices === 0}
            onClick={() => {
              const params = new URLSearchParams({
                periodMonth: String(periodMonth),
                periodYear: String(periodYear),
              });
              if (selectedFranchiseeId) {
                params.set("franchiseeId", selectedFranchiseeId);
              }
              window.location.href = `/api/clients/commission-invoices/export?${params.toString()}`;
            }}
          >
            <Download className="h-4 w-4 me-2" />
            ייצא לחשבשבת
          </Button>
          <HashavshevetSendButton
            exportType="client_commission_invoices"
            disabled={totals.invoices === 0}
            params={{ periodMonth, periodYear, franchiseeId: selectedFranchiseeId ?? undefined }}
          />
          <Button onClick={() => setUploadDialogOpen(true)}>
            <Upload className="h-4 w-4 me-2" />
            העלאת חשבונית
          </Button>
        </div>
      </div>

      {/* Period Selector + Franchisee Filter */}
      <div className="flex flex-wrap items-center justify-center gap-4">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={goToPrevMonth}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <span className="text-lg font-medium min-w-[160px] text-center">
            {MONTHS[periodMonth - 1]} {periodYear}
          </span>
          <Button variant="ghost" size="icon" onClick={goToNextMonth}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
        </div>
        <FranchiseeCombobox
          franchisees={filterFranchisees ?? []}
          selectedId={selectedFranchiseeId}
          onChange={setSelectedFranchiseeId}
          allLabel="כל הזכיינים"
        />
        <Input
          type="search"
          aria-label="חיפוש בטבלה"
          placeholder="חיפוש בכל השורות..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-[220px]"
        />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              סה&quot;כ חשבוניות
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totals.invoices}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-emerald-600">
              תקין
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600">
              {totals.matched}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-amber-600">
              חריג
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600">
              {totals.mismatch}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-blue-600">
              חסר
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {totals.missing}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Flat per-franchisee table */}
      {rowsLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : isSearching && flatRows && flatRows.length > 0 && visibleRows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            אין שורות שמתאימות לחיפוש
          </CardContent>
        </Card>
      ) : visibleRows.length > 0 ? (
        <Card>
          <CardContent className="pt-6">
            <Table dir="rtl">
              <TableHeader>
                <TableRow>
                  <TableHead>לקוח</TableHead>
                  {!selectedFranchiseeId && <TableHead>זכיין</TableHead>}
                  <TableHead className="text-start">סכום דוח לקוח</TableHead>
                  <TableHead className="text-start">סכום חשבונית</TableHead>
                  <TableHead className="text-start">
                    סכום חשבונית לפני מע&quot;מ
                  </TableHead>
                  <TableHead className="text-start">הפרש</TableHead>
                  <TableHead className="text-center">סטטוס</TableHead>
                  <TableHead className="text-center">הערה</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((row) => (
                  <TableRow key={getRowKey(row)}>
                    <TableCell className="font-medium">
                      {row.clientName}
                      {row.clientCode && (
                        <Badge
                          variant="outline"
                          className="font-mono text-xs ms-2"
                        >
                          {row.clientCode}
                        </Badge>
                      )}
                    </TableCell>
                    {!selectedFranchiseeId && (
                      <TableCell>{row.franchiseeName}</TableCell>
                    )}
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="tabular-nums">
                          {formatAmountDetailed(row.reportTotalAmount)}
                        </span>
                        <DocumentLink
                          documentId={row.reportDocumentId}
                          variant="emerald"
                        />
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="tabular-nums">
                          {formatAmountDetailed(row.invoiceAmount)}
                        </span>
                        {isAllocationNumberMissing(
                          row.invoiceAmount,
                          row.invoiceAllocationNumber
                        ) ? (
                          <TooltipProvider delayDuration={200}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <AlertTriangle
                                  className="h-3.5 w-3.5 text-amber-500"
                                  aria-label="חסר מספר הקצאה"
                                />
                              </TooltipTrigger>
                              <TooltipContent dir="rtl">
                                חשבונית מעל ₪
                                {ALLOCATION_NUMBER_THRESHOLD.toLocaleString()}{" "}
                                ללא מספר הקצאה — נדרש על פי חוק
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        ) : null}
                        <DocumentLink
                          documentId={row.invoiceDocumentId}
                          fileName={row.invoiceFileName}
                          variant="blue"
                        />
                        <InvoiceSourceBadge source={row.invoiceSource} />
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="tabular-nums">
                        {formatAmountDetailed(row.invoiceAmountExVat)}
                      </span>
                    </TableCell>
                    <TableCell>
                      {row.difference !== null ? (
                        <span
                          className={cn(
                            "tabular-nums",
                            Math.abs(row.difference) > 30
                              ? "text-amber-600 font-medium"
                              : "text-muted-foreground"
                          )}
                        >
                          {row.difference > 0 ? "+" : ""}
                          {formatAmountDetailed(row.difference)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      <VerificationStatusBadge status={row.verificationStatus} />
                    </TableCell>
                    <TableCell className="text-center">
                      <InvoiceNoteCell
                        documentId={row.invoiceDocumentId}
                        initialNote={row.invoiceNotes}
                        onOpenChange={trackEditor(getRowKey(row), "note")}
                      />
                    </TableCell>
                    <TableCell>
                      {row.invoiceDocumentId && (
                        <ReassignFranchiseeAction
                          documentId={row.invoiceDocumentId}
                          currentFranchiseeId={row.franchiseeId}
                          currentFranchiseeName={row.franchiseeName}
                          candidates={
                            franchiseesByClient.get(row.clientId) ?? []
                          }
                          onOpenChange={trackEditor(getRowKey(row), "franchisee")}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="font-medium">
                    {isSearching ? <>סה&quot;כ בחיפוש</> : <>סה&quot;כ</>}
                  </TableCell>
                  {!selectedFranchiseeId && <TableCell />}
                  <TableCell className="tabular-nums font-medium">
                    {formatAmountDetailed(columnTotals.reportTotal)}
                  </TableCell>
                  <TableCell className="tabular-nums font-medium">
                    {formatAmountDetailed(columnTotals.invoiceTotal)}
                  </TableCell>
                  <TableCell className="tabular-nums font-medium">
                    {formatAmountDetailed(columnTotals.invoiceExVatTotal)}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "tabular-nums font-medium",
                      Math.abs(columnTotals.differenceTotal) > 30
                        ? "text-amber-600"
                        : "text-muted-foreground"
                    )}
                  >
                    {columnTotals.differenceTotal > 0 ? "+" : ""}
                    {formatAmountDetailed(columnTotals.differenceTotal)}
                  </TableCell>
                  <TableCell />
                  <TableCell />
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
            <TablePager {...pagination} onPageChange={handlePageChange} />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            אין נתונים לתקופה זו
          </CardContent>
        </Card>
      )}

      {/* Upload Dialog */}
      <UploadInvoiceDialog
        open={uploadDialogOpen}
        onOpenChange={setUploadDialogOpen}
        clients={clients ?? []}
        periodMonth={periodMonth}
        periodYear={periodYear}
        setPeriodMonth={setPeriodMonth}
        setPeriodYear={setPeriodYear}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Reassign Franchisee Action
// ─────────────────────────────────────────────────────────────────────────────

function ReassignFranchiseeAction({
  documentId,
  currentFranchiseeId,
  currentFranchiseeName,
  candidates,
  onOpenChange,
}: {
  documentId: string;
  currentFranchiseeId: string;
  currentFranchiseeName: string;
  candidates: Array<{ id: string; name: string }>;
  onOpenChange: (open: boolean) => void;
}) {
  const [open, setOpenState] = useState(false);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange(next);
  };
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const queryClient = useQueryClient();

  const others = candidates.filter((c) => c.id !== currentFranchiseeId);

  const handleSave = async () => {
    if (!selectedId) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/clients/documents/${documentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ franchiseeId: selectedId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error ?? "שגיאה בשינוי שיוך הזכיין");
        return;
      }
      toast.success("שיוך הזכיין עודכן");
      queryClient.invalidateQueries({ queryKey: commissionInvoiceKeys.all });
      setOpen(false);
      setSelectedId(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "שגיאה בשינוי שיוך הזכיין");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSelectedId(null);
      }}
    >
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        title="שנה שיוך זכיין"
        onClick={() => setOpen(true)}
      >
        <UserCog className="h-4 w-4" />
      </Button>
      <DialogContent className="sm:max-w-[420px]" dir="rtl">
        <DialogHeader>
          <DialogTitle>שינוי שיוך זכיין</DialogTitle>
          <DialogDescription>
            החשבונית משויכת כעת ל-<strong>{currentFranchiseeName}</strong>.
            בחר זכיין אחר מאותו לקוח.
          </DialogDescription>
        </DialogHeader>
        <div className="py-2">
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={pickerOpen}
                className="w-full justify-between font-normal"
                dir="rtl"
              >
                <span className={cn(!selectedId && "text-muted-foreground")}>
                  {selectedId
                    ? others.find((o) => o.id === selectedId)?.name
                    : "בחר זכיין..."}
                </span>
                <ChevronsUpDown className="h-3.5 w-3.5 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[380px] p-0" align="start" dir="rtl">
              <Command>
                <CommandInput placeholder="חפש זכיין..." className="h-9" />
                <CommandList>
                  <CommandEmpty>לא נמצאו זכיינים</CommandEmpty>
                  <CommandGroup>
                    {others.map((f) => (
                      <CommandItem
                        key={f.id}
                        value={`${f.name} ${f.id}`}
                        onSelect={() => {
                          setSelectedId(f.id);
                          setPickerOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "me-2 h-4 w-4",
                            selectedId === f.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        {f.name}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={isSaving}>
            ביטול
          </Button>
          <Button onClick={handleSave} disabled={!selectedId || isSaving}>
            {isSaving && <Loader2 className="h-4 w-4 me-2 animate-spin" />}
            שמור
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Status Badge
// ─────────────────────────────────────────────────────────────────────────────

function VerificationStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "matched":
      return (
        <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
          <CheckCircle2 className="h-3 w-3 me-1" />
          {VERIFICATION_STATUS_LABELS.matched}
        </Badge>
      );
    case "mismatch":
      return (
        <Badge variant="destructive">
          <AlertTriangle className="h-3 w-3 me-1" />
          {VERIFICATION_STATUS_LABELS.mismatch}
        </Badge>
      );
    case "missing_invoice":
      return (
        <Badge variant="secondary">
          <Clock className="h-3 w-3 me-1" />
          {VERIFICATION_STATUS_LABELS.missing_invoice}
        </Badge>
      );
    case "missing_report":
      return (
        <Badge variant="outline">
          <Clock className="h-3 w-3 me-1" />
          {VERIFICATION_STATUS_LABELS.missing_report}
        </Badge>
      );
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Upload Dialog — multi-file, auto-match franchisee from PDF
// ─────────────────────────────────────────────────────────────────────────────

type FileStatus =
  | "pending"
  | "uploading"
  | "success"
  | "error"
  | "needs_franchisee";

interface FileRow {
  id: string;
  file: File;
  status: FileStatus;
  message?: string;
  invoiceNumber?: string | null;
  allocationNumber?: string | null;
  totalAmount?: number | null;
  periodMonth?: number | null;
  periodYear?: number | null;
  franchiseeName?: string | null;
  extractedName?: string | null;
  candidates?: Array<{ id: string; name: string; confidence: number }>;
  pickedFranchiseeId?: string;
}

interface UploadInvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clients: Array<{ id: string; name: string; code: string | null }>;
  periodMonth: number;
  periodYear: number;
  setPeriodMonth: (month: number) => void;
  setPeriodYear: (year: number) => void;
}

function UploadInvoiceDialog({
  open,
  onOpenChange,
  clients,
  periodMonth,
  periodYear,
  setPeriodMonth,
  setPeriodYear,
}: UploadInvoiceDialogProps) {
  const [clientId, setClientId] = useState("");
  const [rows, setRows] = useState<FileRow[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  // category=all so the picker can fall back to ANY franchisee (incl. "other")
  // when the server can't auto-match from the PDF.
  const { data: allFranchisees, isLoading: franchiseesLoading } =
    useFranchisees({ category: "all" });
  const queryClient = useQueryClient();

  const reset = useCallback(() => {
    setClientId("");
    setRows([]);
    setIsUploading(false);
  }, []);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) reset();
    onOpenChange(nextOpen);
  };

  const [isDragging, setIsDragging] = useState(false);

  const addFiles = useCallback((files: File[]) => {
    const pdfs = files.filter(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    if (pdfs.length === 0) return;
    if (pdfs.length < files.length) {
      toast.warning("רק קבצי PDF התווספו; שאר הקבצים נפסלו");
    }
    const newRows: FileRow[] = pdfs.map((f) => ({
      id: `${f.name}-${f.size}-${f.lastModified}`,
      file: f,
      status: "pending",
    }));
    setRows((prev) => [...prev, ...newRows]);
  }, []);

  const handleFilesPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    addFiles(picked);
    // allow re-selecting the same file after removing it
    e.target.value = "";
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (isUploading || !clientId) return;
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isUploading || !clientId) return;
    addFiles(Array.from(e.dataTransfer.files ?? []));
  };

  const updateRow = useCallback(
    (id: string, patch: Partial<FileRow>) => {
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    },
    []
  );

  const removeRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  type UploadOutcome = "success" | "needs_franchisee" | "error" | "skipped";

  const uploadOne = useCallback(
    async (row: FileRow, explicitFranchiseeId?: string): Promise<UploadOutcome> => {
      const formData = new FormData();
      formData.append("file", row.file);
      formData.append("documentType", "commission_invoice");
      formData.append("clientId", clientId);
      formData.append("periodMonth", String(periodMonth));
      formData.append("periodYear", String(periodYear));
      if (explicitFranchiseeId) {
        formData.append("franchiseeId", explicitFranchiseeId);
      }

      updateRow(row.id, { status: "uploading", message: undefined });

      try {
        const res = await fetch("/api/clients/documents", {
          method: "POST",
          body: formData,
        });
        const data = await res.json().catch(() => ({}));

        if (res.status === 422 && data?.needsFranchiseeSelection) {
          updateRow(row.id, {
            status: "needs_franchisee",
            message: data.error,
            extractedName: data.extractedName ?? null,
            candidates: data.candidates ?? [],
          });
          return "needs_franchisee";
        }

        if (!res.ok) {
          updateRow(row.id, {
            status: "error",
            message: data?.error ?? "שגיאה בהעלאת חשבונית",
          });
          return "error";
        }

        // Success — pull parsed data for display
        const doc = data?.document ?? {};
        const pr = data?.processingResult?.data ?? {};
        const matchedFranchiseeName =
          (allFranchisees ?? []).find(
            (f: { id: string; name: string }) => f.id === doc.franchiseeId
          )?.name ?? null;

        updateRow(row.id, {
          status: "success",
          message: data?.skippedDuplicate ? "כבר הועלה (דילוג)" : undefined,
          invoiceNumber: pr.invoiceNumber ?? doc.invoiceNumber ?? null,
          allocationNumber: pr.allocationNumber ?? doc.allocationNumber ?? null,
          totalAmount:
            pr.totalAmount ??
            (doc.totalAmount ? parseFloat(doc.totalAmount) : null),
          periodMonth: pr.periodMonth ?? doc.periodMonth ?? null,
          periodYear: pr.periodYear ?? doc.periodYear ?? null,
          franchiseeName: matchedFranchiseeName,
        });
        return "success";
      } catch (err) {
        updateRow(row.id, {
          status: "error",
          message: err instanceof Error ? err.message : "שגיאה בהעלאה",
        });
        return "error";
      }
    },
    [clientId, periodMonth, periodYear, allFranchisees, updateRow]
  );

  const handleUploadAll = async () => {
    if (!clientId || rows.length === 0) return;
    setIsUploading(true);

    let ok = 0;
    let needsFr = 0;
    let errs = 0;
    // Sequential — each call runs a PDF parse on the server; avoids burst.
    for (const row of rows) {
      if (row.status === "success" || row.status === "uploading") {
        continue;
      }
      const outcome = await uploadOne(row);
      if (outcome === "success") ok++;
      else if (outcome === "needs_franchisee") needsFr++;
      else if (outcome === "error") errs++;
    }

    setIsUploading(false);

    const parts: string[] = [];
    if (ok > 0) parts.push(`${ok} הועלו`);
    if (needsFr > 0) parts.push(`${needsFr} דורשים בחירת זכיין`);
    if (errs > 0) parts.push(`${errs} שגיאות`);
    if (parts.length > 0) {
      toast.success(parts.join(" | "), { duration: 6000 });
    }

    queryClient.invalidateQueries({ queryKey: commissionInvoiceKeys.all });
  };

  const retryWithFranchisee = (row: FileRow, franchiseeId?: string) => {
    const targetId = franchiseeId ?? row.pickedFranchiseeId;
    if (!targetId) return;
    void uploadOne(row, targetId);
  };

  const hasPendingOrNeedsFranchisee = rows.some(
    (r) => r.status === "pending" || r.status === "needs_franchisee"
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="sm:max-w-[900px] max-h-[85vh] overflow-y-auto"
        dir="rtl"
      >
        <DialogHeader>
          <DialogTitle>העלאת חשבוניות עמלה</DialogTitle>
          <DialogDescription>
            אפשר לבחור מספר PDF-ים באותו מייל. הזכיין יזוהה אוטומטית
            מתוך תוכן החשבונית.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          {/* Client + period */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label>לקוח</Label>
              <Select
                value={clientId}
                onValueChange={setClientId}
                dir="rtl"
                disabled={isUploading}
              >
                <SelectTrigger>
                  <SelectValue placeholder="בחר לקוח" />
                </SelectTrigger>
                <SelectContent dir="rtl">
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.code && ` (${c.code})`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label>תקופה</Label>
              <div className="grid grid-cols-2 gap-2">
                <Select
                  value={String(periodMonth)}
                  onValueChange={(v) => setPeriodMonth(parseInt(v))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
                    {MONTHS.map((name, idx) => (
                      <SelectItem key={idx + 1} value={String(idx + 1)}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={String(periodYear)}
                  onValueChange={(v) => setPeriodYear(parseInt(v))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
                    {[2024, 2025, 2026, 2027].map((y) => (
                      <SelectItem key={y} value={String(y)}>
                        {y}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">
                תקופה תעודכן אוטומטית מהחשבונית אם תזוהה
              </p>
            </div>
          </div>

          {/* File input + drag-drop zone */}
          <div className="grid gap-2">
            <Label>קבצי חשבונית (PDF — ניתן לבחור מספר קבצים או לגרור לכאן)</Label>
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={cn(
                "rounded-md border-2 border-dashed p-4 transition-colors",
                isDragging
                  ? "border-primary bg-primary/5"
                  : "border-muted-foreground/25",
                (isUploading || !clientId) && "opacity-60"
              )}
            >
              <Input
                type="file"
                accept=".pdf,application/pdf"
                multiple
                dir="ltr"
                disabled={isUploading || !clientId}
                onChange={handleFilesPicked}
              />
              <p className="text-xs text-muted-foreground text-center mt-2">
                {isDragging ? "שחרר כאן להוספת הקבצים" : "ניתן גם לגרור קבצי PDF לתיבה זו"}
              </p>
            </div>
            {!clientId && (
              <p className="text-xs text-amber-600">
                יש לבחור לקוח לפני העלאת קבצים
              </p>
            )}
          </div>

          {/* Files table */}
          {rows.length > 0 && (
            <div className="rounded-md border overflow-hidden">
              <Table dir="rtl">
                <TableHeader>
                  <TableRow>
                    <TableHead>קובץ</TableHead>
                    <TableHead className="text-center">סטטוס</TableHead>
                    <TableHead>מס׳ חשבונית</TableHead>
                    <TableHead>סכום</TableHead>
                    <TableHead>זכיין / הערה</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell
                        className="max-w-[200px] truncate text-xs"
                        title={row.file.name}
                      >
                        {row.file.name}
                      </TableCell>
                      <TableCell className="text-center">
                        <FileStatusBadge status={row.status} />
                      </TableCell>
                      <TableCell className="text-xs">
                        {row.invoiceNumber ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="inline-flex items-center gap-1">
                          {formatAmountDetailed(row.totalAmount ?? null)}
                          {isAllocationNumberMissing(
                            row.totalAmount,
                            row.allocationNumber
                          ) ? (
                            <TooltipProvider delayDuration={200}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <AlertTriangle
                                    className="h-3.5 w-3.5 text-amber-500"
                                    aria-label="חסר מספר הקצאה"
                                  />
                                </TooltipTrigger>
                                <TooltipContent dir="rtl">
                                  חשבונית מעל ₪
                                  {ALLOCATION_NUMBER_THRESHOLD.toLocaleString()}{" "}
                                  ללא מספר הקצאה — נדרש על פי חוק
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          ) : null}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">
                        {row.status === "needs_franchisee" ? (
                          <FranchiseePicker
                            row={row}
                            allFranchisees={allFranchisees ?? []}
                            isLoading={franchiseesLoading}
                            onPick={(franchiseeId) => {
                              updateRow(row.id, {
                                pickedFranchiseeId: franchiseeId,
                              });
                              retryWithFranchisee(row, franchiseeId);
                            }}
                          />
                        ) : row.status === "success" ? (
                          <span className="text-emerald-700">
                            {row.franchiseeName ?? "—"}
                          </span>
                        ) : row.message ? (
                          <span className="text-red-600">{row.message}</span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        {row.status === "needs_franchisee" &&
                        row.pickedFranchiseeId ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => retryWithFranchisee(row)}
                            disabled={isUploading}
                          >
                            נסה שוב
                          </Button>
                        ) : row.status === "pending" ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => removeRow(row.id)}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={isUploading}
          >
            {rows.some((r) => r.status === "success") ? "סגור" : "ביטול"}
          </Button>
          <Button
            onClick={handleUploadAll}
            disabled={
              !clientId ||
              rows.length === 0 ||
              isUploading ||
              !hasPendingOrNeedsFranchisee
            }
          >
            {isUploading && <Loader2 className="h-4 w-4 me-2 animate-spin" />}
            {isUploading
              ? "מעלה..."
              : `העלה ${rows.filter((r) => r.status === "pending").length || ""} קבצים`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FileStatusBadge({ status }: { status: FileStatus }) {
  switch (status) {
    case "pending":
      return <Badge variant="outline">ממתין</Badge>;
    case "uploading":
      return (
        <Badge variant="outline" className="gap-1">
          <Loader2 className="h-3 w-3 animate-spin" />
          מעלה
        </Badge>
      );
    case "success":
      return (
        <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
          <CheckCircle2 className="h-3 w-3 me-1" />
          הועלה
        </Badge>
      );
    case "needs_franchisee":
      return (
        <Badge variant="secondary" className="gap-1">
          <AlertTriangle className="h-3 w-3" />
          זכיין?
        </Badge>
      );
    case "error":
      return (
        <Badge variant="destructive" className="gap-1">
          <AlertTriangle className="h-3 w-3" />
          שגיאה
        </Badge>
      );
  }
}

function FranchiseePicker({
  row,
  allFranchisees,
  isLoading,
  onPick,
}: {
  row: FileRow;
  allFranchisees: Array<{ id: string; name: string }>;
  isLoading?: boolean;
  onPick: (franchiseeId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const candidates = (row.candidates ?? []).filter((c) => c.id);
  const candidateIds = new Set(candidates.map((c) => c.id));
  const remaining = allFranchisees.filter(
    (f) => f.id && !candidateIds.has(f.id)
  );

  const selectedName = row.pickedFranchiseeId
    ? (candidates.find((c) => c.id === row.pickedFranchiseeId)?.name ??
        allFranchisees.find((f) => f.id === row.pickedFranchiseeId)?.name ??
        null)
    : null;

  const handleSelect = (franchiseeId: string) => {
    onPick(franchiseeId);
    setOpen(false);
  };

  return (
    <div className="space-y-1">
      {row.extractedName && (
        <div className="text-xs text-muted-foreground">
          זוהה: &quot;{row.extractedName}&quot;
        </div>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="h-8 w-full justify-between text-xs font-normal"
            dir="rtl"
          >
            <span className={cn(!selectedName && "text-muted-foreground")}>
              {isLoading && !selectedName
                ? "טוען זכיינים..."
                : (selectedName ?? "בחר זכיין...")}
            </span>
            <ChevronsUpDown className="h-3.5 w-3.5 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[280px] p-0"
          align="start"
          dir="rtl"
        >
          <Command>
            <CommandInput placeholder="חפש זכיין..." className="h-9" />
            <CommandList>
              <CommandEmpty>לא נמצאו זכיינים</CommandEmpty>
              {candidates.length > 0 && (
                <CommandGroup heading="התאמות מוצעות">
                  {candidates.map((c) => (
                    <CommandItem
                      key={c.id}
                      value={`${c.name} ${c.id}`}
                      onSelect={() => handleSelect(c.id)}
                    >
                      <Check
                        className={cn(
                          "me-2 h-4 w-4",
                          row.pickedFranchiseeId === c.id
                            ? "opacity-100"
                            : "opacity-0"
                        )}
                      />
                      {c.name} ({Math.round(c.confidence * 100)}%)
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {remaining.length > 0 && (
                <CommandGroup
                  heading={candidates.length > 0 ? "כל הזכיינים" : undefined}
                >
                  {remaining.map((f) => (
                    <CommandItem
                      key={f.id}
                      value={`${f.name} ${f.id}`}
                      onSelect={() => handleSelect(f.id)}
                    >
                      <Check
                        className={cn(
                          "me-2 h-4 w-4",
                          row.pickedFranchiseeId === f.id
                            ? "opacity-100"
                            : "opacity-0"
                        )}
                      />
                      {f.name}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

