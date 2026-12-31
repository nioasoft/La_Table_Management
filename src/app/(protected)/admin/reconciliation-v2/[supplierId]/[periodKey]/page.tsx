"use client";

import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { use, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { withBack } from "@/lib/back-link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, ArrowRight, Check, AlertTriangle, Scale } from "lucide-react";
import {
  ComparisonTable,
  FileApprovalSection,
  ReconciliationActions,
  StatusBadge,
  SupplierNotes,
} from "@/components/reconciliation-v2";
import {
  useReconciliationSessionWithComparisons,
  useReconciliationSuppliersWithFiles,
  useUpdateComparisonStatus,
  useUndoApproval,
  useAddToReviewQueue,
  useApproveSessionFile,
  useRejectSessionFile,
  useBackToProcessing,
  useRefreshComparison,
  useRebuildSession,
  reconciliationV2Keys,
} from "@/queries/reconciliation-v2";

// Threshold for auto-approval (duplicated from data-access to avoid server-only import)
const RECONCILIATION_THRESHOLD = 30;
import { toast } from "sonner";
import { format } from "date-fns";
import { he as translations } from "@/lib/translations/he";
import { he } from "date-fns/locale";
import { useQueryClient } from "@tanstack/react-query";

interface PageProps {
  params: Promise<{
    supplierId: string;
    periodKey: string;
  }>;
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

function formatPeriodDate(dateString: string): string {
  try {
    const date = new Date(dateString);
    return format(date, "MMMM yyyy", { locale: he });
  } catch {
    return dateString;
  }
}

export default function ReconciliationComparisonPage({ params }: PageProps) {
  const { supplierId, periodKey } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  // Parse period key to get dates
  const [periodStartDate, periodEndDate] = periodKey.split("_");

  // ?sessionId=... lets us pin to a specific run (used after Match-All to jump to the new run).
  const sessionIdFromUrl = searchParams.get("sessionId");

  // Fetch session data - find by supplier and period
  const { data, isLoading, error, refetch } = useReconciliationSessionWithComparisons(null, {
    enabled: false,
  });

  // We need to first get the session ID based on supplier and period
  const [sessionId, setSessionId] = useState<string | null>(sessionIdFromUrl);
  const sessionQuery = useReconciliationSessionWithComparisons(sessionId, {
    enabled: !!sessionId,
  });

  // Sync sessionId state with the URL param so Match-All navigation lands on the new run.
  useMemo(() => {
    if (sessionIdFromUrl && sessionIdFromUrl !== sessionId) {
      setSessionId(sessionIdFromUrl);
    }
  }, [sessionIdFromUrl, sessionId]);

  // A pinned sessionId goes stale whenever the session is replaced — "התחל סשן
  // חדש" deletes it, and an open tab (or a bookmarked link) then 404s forever.
  // Drop it and fall back to the period lookup below instead of showing an error.
  const sessionMissing =
    (sessionQuery.error as { status?: number } | null)?.status === 404;
  useEffect(() => {
    if (!sessionMissing) return;
    setSessionId(null);
    if (sessionIdFromUrl) {
      const params = new URLSearchParams(window.location.search);
      params.delete("sessionId");
      const query = params.toString();
      router.replace(`${window.location.pathname}${query ? `?${query}` : ""}`);
    }
  }, [sessionMissing, sessionIdFromUrl, router]);

  // On mount (or when no explicit sessionId is in the URL), look up the active session for this period.
  useMemo(() => {
    if (sessionIdFromUrl) return;

    const findSession = async () => {
      try {
        const periodsRes = await fetchWithTimeout(
          `/api/reconciliation-v2/suppliers/${supplierId}/periods`
        );
        if (periodsRes.ok) {
          const periods = await periodsRes.json();
          const matchingPeriod = periods.find(
            (p: { periodKey: string }) => p.periodKey === periodKey
          );
          if (matchingPeriod?.existingSessionId) {
            setSessionId(matchingPeriod.existingSessionId);
          }
        }
      } catch (err) {
        console.error("Error finding session:", err);
      }
    };

    findSession();
  }, [supplierId, periodKey, periodStartDate, periodEndDate, sessionIdFromUrl]);

  const updateStatus = useUpdateComparisonStatus();
  const undoApproval = useUndoApproval();
  const addToQueue = useAddToReviewQueue();
  const approveFile = useApproveSessionFile();
  const rejectFile = useRejectSessionFile();
  const backToProcessing = useBackToProcessing();
  const refreshComparison = useRefreshComparison(sessionId || "");
  const rebuildSession = useRebuildSession();

  // Get supplier data with notes
  const { data: suppliers } = useReconciliationSuppliersWithFiles();
  const currentSupplier = suppliers?.find((s) => s.id === supplierId);

  const handleApprove = async (comparisonId: string) => {
    try {
      await updateStatus.mutateAsync({
        comparisonId,
        status: "manually_approved",
      });
      queryClient.invalidateQueries({
        queryKey: reconciliationV2Keys.sessionWithComparisons(sessionId || ""),
      });
      toast.success("השוואה אושרה");
    } catch (error) {
      toast.error("שגיאה באישור השוואה");
    }
  };

  const handleUndoApproval = async (comparisonId: string) => {
    if (!sessionId) return;
    try {
      await undoApproval.mutateAsync({ comparisonId, sessionId });
      toast.success(translations.reconciliationV2.undoApprovalDone);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "שגיאה בביטול האישור");
    }
  };

  const handleSendToReview = async (comparisonId: string) => {
    if (!sessionId) return;
    try {
      await addToQueue.mutateAsync({
        comparisonId,
        sessionId,
      });
      queryClient.invalidateQueries({
        queryKey: reconciliationV2Keys.sessionWithComparisons(sessionId),
      });
      toast.success("נוסף לתור בדיקה");
    } catch (error) {
      toast.error("שגיאה בהוספה לתור בדיקה");
    }
  };

  const handleRefreshComparison = async (comparisonId: string) => {
    try {
      await refreshComparison.mutateAsync(comparisonId);
      toast.success("נתוני הזכיין רועננו");
    } catch (error) {
      const message = error instanceof Error ? error.message : "שגיאה ברענון נתוני הזכיין";
      toast.error(message);
    }
  };

  const handleApproveFile = async () => {
    if (!sessionId) return;
    try {
      await approveFile.mutateAsync(sessionId);
      queryClient.invalidateQueries({
        queryKey: reconciliationV2Keys.sessionWithComparisons(sessionId),
      });
      toast.success("קובץ אושר בהצלחה");
    } catch (error) {
      toast.error("שגיאה באישור הקובץ");
    }
  };

  const handleRejectFile = async (reason: string, sendEmail: boolean) => {
    if (!sessionId) return;
    try {
      await rejectFile.mutateAsync({
        sessionId,
        reason,
        sendEmail,
      });
      queryClient.invalidateQueries({
        queryKey: reconciliationV2Keys.sessionWithComparisons(sessionId),
      });
      toast.success("קובץ נדחה");
    } catch (error) {
      toast.error("שגיאה בדחיית הקובץ");
    }
  };

  const handleRebuildSession = async () => {
    if (!sessionId) return;
    try {
      const result = await rebuildSession.mutateAsync(sessionId);
      // The rebuild archives this run and creates a fresh one — switch to it.
      setSessionId(result.session.id);
      toast.success("הסשן נבנה מחדש מהנתונים העדכניים");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "שגיאה בבניית הסשן מחדש";
      toast.error(message);
    }
  };

  const handleBackToProcessing = async () => {
    if (!sessionId) return;
    try {
      const result = await backToProcessing.mutateAsync(sessionId);
      toast.success("הקובץ נשלח לעיבוד מחדש");
      router.push(
        withBack(
          `/admin/supplier-files/review/${result.supplierFileId}?reprocessed=1`,
          `/admin/reconciliation-v2/${supplierId}/${periodKey}`
        )
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "שגיאה בהחזרת הקובץ לעיבוד";
      toast.error(message);
    }
  };

  if (!sessionId && !isLoading) {
    return (
      <div className="container max-w-6xl py-8">
        <div className="text-center py-12">
          <Loader2 className="h-8 w-8 mx-auto mb-4 animate-spin text-muted-foreground" />
          <p className="text-muted-foreground">טוען סשן התאמה...</p>
        </div>
      </div>
    );
  }

  if (sessionQuery.isLoading) {
    return (
      <div className="container max-w-6xl py-8">
        <div className="text-center py-12">
          <Loader2 className="h-8 w-8 mx-auto mb-4 animate-spin text-muted-foreground" />
          <p className="text-muted-foreground">טוען נתוני השוואה...</p>
        </div>
      </div>
    );
  }

  if (sessionQuery.error || !sessionQuery.data) {
    return (
      <div className="container max-w-6xl py-8">
        <div className="text-center py-12">
          <AlertTriangle className="h-8 w-8 mx-auto mb-4 text-destructive" />
          <p className="text-destructive">שגיאה בטעינת נתוני ההשוואה</p>
          <Link href="/admin/reconciliation-v2">
            <Button variant="outline" className="mt-4">
              חזרה לבחירת ספק
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const { session, comparisons } = sessionQuery.data;
  const canApproveFile = session.needsReviewCount === 0 && session.toReviewQueueCount === 0;
  const isArchived = !!session.archivedAt;
  const canUndoApproval =
    !isArchived && session.status !== "file_approved" && session.status !== "file_rejected";
  const isStale = !isArchived && !!session.staleAt;

  return (
    <div className="container max-w-6xl py-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          {/* Back to wherever we came from (e.g. the filtered sessions list keeps
              its filters in the URL). A tab opened straight on a session link
              has nothing to go back to — fall back to the supplier picker. */}
          <Button
            variant="ghost"
            size="icon"
            aria-label="חזרה"
            onClick={() =>
              window.history.length > 1 ? router.back() : router.push("/admin/reconciliation-v2")
            }
          >
            <ArrowRight className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Scale className="h-6 w-6 text-primary" />
              התאמת ספק: {session.supplierName}
            </h1>
            <p className="text-muted-foreground">
              {formatPeriodDate(session.periodStartDate)} - {formatPeriodDate(session.periodEndDate)}
            </p>
          </div>
        </div>
        <StatusBadge status={session.status} />
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">סה״כ זכיינים</div>
            <div className="text-2xl font-bold">{session.totalFranchisees}</div>
          </CardContent>
        </Card>
        <Card className="bg-green-50 dark:bg-green-950/20">
          <CardContent className="p-4">
            <div className="text-sm text-green-600">מאושרים</div>
            <div className="text-2xl font-bold text-green-600">{session.approvedCount}</div>
          </CardContent>
        </Card>
        <Card className="bg-amber-50 dark:bg-amber-950/20">
          <CardContent className="p-4">
            <div className="text-sm text-amber-600">לבדיקה</div>
            <div className="text-2xl font-bold text-amber-600">{session.needsReviewCount}</div>
          </CardContent>
        </Card>
        <Card className="bg-blue-50 dark:bg-blue-950/20">
          <CardContent className="p-4">
            <div className="text-sm text-blue-600">בתור</div>
            <div className="text-2xl font-bold text-blue-600">{session.toReviewQueueCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">סה״כ הפרש</div>
            <div className="text-2xl font-bold">
              {formatCurrency(session.totalDifference)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Summary Card */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">סיכום סכומים</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-8 text-center">
            <div>
              <div className="text-sm text-muted-foreground mb-1">סכום ספק</div>
              <div className="text-xl font-bold">
                {formatCurrency(session.totalSupplierAmount)}
              </div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground mb-1">סכום זכיינים</div>
              <div className="text-xl font-bold">
                {formatCurrency(session.totalFranchiseeAmount)}
              </div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground mb-1">הפרש כולל</div>
              <div className="text-xl font-bold">
                {formatCurrency(session.totalDifference)}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Threshold Info */}
      <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg text-sm">
        <Check className="h-4 w-4 text-green-600" />
        <span>
          הפרשים עד <strong>₪{RECONCILIATION_THRESHOLD}</strong> מאושרים אוטומטית
        </span>
      </div>

      {/* Archived banner — shown when viewing a previous run */}
      {isArchived && session.runNumber > 1 && (
        <div className="flex items-center gap-2 p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg text-sm">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          <span className="text-amber-900 dark:text-amber-100">
            סשן זה הוא Run #{session.runNumber} ונארכב — לתצוגת היסטוריה בלבד.
            הפעולות מושבתות.
          </span>
        </div>
      )}

      {/* Stale banner — a newer supplier file or BKMV upload landed for this
          period after the session was built, so its amounts are out of date.
          Untouched sessions are rebuilt automatically; this one has approvals,
          notes or a file decision, so the rebuild waits for Reut. */}
      {isStale && (
        <div className="flex items-center justify-between gap-3 p-3 bg-orange-50 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900 rounded-lg text-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-orange-600" />
            <span className="text-orange-900 dark:text-orange-100">
              הסשן אינו מעודכן — התקבל קובץ ספק או דוח זכיין (מבנה אחיד) חדש לתקופה זו.
              לחצו &quot;בנה מחדש&quot; כדי לראות את הנתונים העדכניים. אישורים והערות
              שהוזנו כאן יישארו בריצה הקודמת ולא יועברו לריצה החדשה.
            </span>
          </div>
          <Button
            size="sm"
            onClick={handleRebuildSession}
            disabled={rebuildSession.isPending}
          >
            {rebuildSession.isPending && (
              <Loader2 className="h-4 w-4 me-2 animate-spin" />
            )}
            בנה מחדש
          </Button>
        </div>
      )}

      {/* Action toolbar: Match-All, Download, Send Email, Restart */}
      <ReconciliationActions
        sessionId={session.id}
        supplierId={session.supplierId}
        supplierName={session.supplierName}
        supplierFileId={session.supplierFileId}
        periodStartDate={session.periodStartDate}
        periodEndDate={session.periodEndDate}
        comparisons={comparisons}
        isArchived={isArchived}
      />

      {/* Supplier Notes */}
      {currentSupplier?.notes && (
        <SupplierNotes
          supplierId={supplierId}
          notes={currentSupplier.notes}
        />
      )}

      {/* Comparisons Table */}
      <Card>
        <CardHeader>
          <CardTitle>השוואות</CardTitle>
          <CardDescription>
            רשימת כל ההשוואות בין סכומי הספק לסכומי הזכיינים
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ComparisonTable
            comparisons={comparisons}
            onApprove={handleApprove}
            onSendToReview={handleSendToReview}
            onRefresh={isArchived ? undefined : handleRefreshComparison}
            onUndoApproval={canUndoApproval ? handleUndoApproval : undefined}
            isUpdating={updateStatus.isPending || addToQueue.isPending || undoApproval.isPending}
            refreshingComparisonId={
              refreshComparison.isPending
                ? (refreshComparison.variables as string | undefined) ?? null
                : null
            }
          />
        </CardContent>
      </Card>

      {/* File Approval Section */}
      <Card>
        <CardHeader>
          <CardTitle>אישור/דחיית קובץ</CardTitle>
          <CardDescription>
            {canApproveFile
              ? "כל הפערים טופלו. ניתן לאשר את הקובץ."
              : "יש פערים שממתינים לטיפול. יש לאשר או לשלוח לבדיקה את כל הפריטים לפני אישור הקובץ."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FileApprovalSection
            session={session}
            onApprove={handleApproveFile}
            onReject={handleRejectFile}
            onBackToProcessing={handleBackToProcessing}
            isApproving={approveFile.isPending}
            isRejecting={rejectFile.isPending}
            isReprocessing={backToProcessing.isPending}
            canApprove={canApproveFile}
          />
        </CardContent>
      </Card>
    </div>
  );
}
