"use client";

import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useUrlTab } from "@/hooks/use-url-tab";
import { authClient } from "@/lib/auth-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Coins, Percent, Calendar, Building2, Users, Store, FileSpreadsheet, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ReportLayout,
  ReportFilters,
  ReportSummaryCards,
  ReportDataTable,
  ReportExportButton,
  type ColumnDef,
  type SummaryCardData,
} from "@/components/reports";
import { useReportFilters } from "@/hooks/use-report-filters";
import {
  commissionReportDetailsQuery,
  commissionReportSummaryQuery,
  refreshCommissionReport,
  reportDetailsMatchSummary,
} from "@/queries/commissions";
import type {
  CommissionReportDetailRow,
  CommissionSummaryByBrand,
  CommissionSummaryByPeriod,
  CommissionSummaryBySupplier,
} from "@/data-access/commissions";
import {
  formatCurrency,
  formatPercent,
  formatDateHe,
  formatDateRange,
  commissionStatusOptions,
  getStatusConfig,
} from "@/lib/report-utils";
import { toast } from "sonner";

// ============================================================================
// COLUMN DEFINITIONS
// ============================================================================

const detailColumns: ColumnDef<CommissionReportDetailRow>[] = [
  {
    id: "supplierName",
    header: "ספק",
    accessorKey: "supplierName",
    className: "font-medium",
  },
  {
    id: "franchiseeName",
    header: "זכיין",
    accessorKey: "franchiseeName",
  },
  {
    id: "brandNameHe",
    header: "מותג",
    accessorKey: "brandNameHe",
  },
  {
    id: "period",
    header: "תקופה",
    accessor: (row) => formatDateRange(row.periodStartDate, row.periodEndDate),
    className: "text-sm",
    sortable: false,
  },
  {
    id: "grossAmount",
    header: "כולל מע״מ",
    accessor: (row) => formatCurrency(Number(row.grossAmount)),
    accessorKey: "grossAmount",
  },
  {
    id: "commissionAmount",
    header: "עמלה",
    accessor: (row) => formatCurrency(Number(row.commissionAmount)),
    accessorKey: "commissionAmount",
    className: "font-medium",
  },
  {
    id: "commissionRate",
    header: "שיעור",
    accessor: (row) => formatPercent(Number(row.commissionRate)),
    accessorKey: "commissionRate",
  },
  {
    id: "status",
    header: "סטטוס",
    cell: (row) => {
      const config = getStatusConfig(row.status, "commission");
      return <Badge variant={config.variant}>{config.label}</Badge>;
    },
    accessorKey: "status",
  },
];

const brandColumns: ColumnDef<CommissionSummaryByBrand>[] = [
  { id: "brandNameHe", header: "מותג", accessorKey: "brandNameHe", className: "font-medium" },
  { id: "commissionCount", header: "מספר עמלות", accessorKey: "commissionCount" },
  { id: "totalGrossAmount", header: "סכום כולל מע״מ", accessor: (row) => formatCurrency(row.totalGrossAmount), accessorKey: "totalGrossAmount" },
  { id: "totalNetAmount", header: "סכום לפני מע״מ", accessor: (row) => formatCurrency(row.totalNetAmount), accessorKey: "totalNetAmount" },
  { id: "totalCommissionAmount", header: "סכום עמלה", accessor: (row) => formatCurrency(row.totalCommissionAmount), accessorKey: "totalCommissionAmount", className: "font-medium" },
  { id: "avgCommissionRate", header: "עמלה ממוצעת", accessor: (row) => formatPercent(row.avgCommissionRate), accessorKey: "avgCommissionRate" },
];

const periodColumns: ColumnDef<CommissionSummaryByPeriod>[] = [
  { id: "periodStartDate", header: "תאריך התחלה", accessor: (row) => formatDateHe(row.periodStartDate), accessorKey: "periodStartDate" },
  { id: "periodEndDate", header: "תאריך סיום", accessor: (row) => formatDateHe(row.periodEndDate), accessorKey: "periodEndDate" },
  { id: "commissionCount", header: "מספר עמלות", accessorKey: "commissionCount" },
  { id: "totalGrossAmount", header: "סכום כולל מע״מ", accessor: (row) => formatCurrency(row.totalGrossAmount), accessorKey: "totalGrossAmount" },
  { id: "totalNetAmount", header: "סכום לפני מע״מ", accessor: (row) => formatCurrency(row.totalNetAmount), accessorKey: "totalNetAmount" },
  { id: "totalCommissionAmount", header: "סכום עמלה", accessor: (row) => formatCurrency(row.totalCommissionAmount), accessorKey: "totalCommissionAmount", className: "font-medium" },
];

const supplierColumns: ColumnDef<CommissionSummaryBySupplier>[] = [
  { id: "supplierName", header: "ספק", accessorKey: "supplierName", className: "font-medium" },
  { id: "supplierCode", header: "קוד", accessorKey: "supplierCode" },
  { id: "commissionCount", header: "מספר עמלות", accessorKey: "commissionCount" },
  { id: "totalGrossAmount", header: "סכום כולל מע״מ", accessor: (row) => formatCurrency(row.totalGrossAmount), accessorKey: "totalGrossAmount" },
  { id: "totalNetAmount", header: "סכום לפני מע״מ", accessor: (row) => formatCurrency(row.totalNetAmount), accessorKey: "totalNetAmount" },
  { id: "totalCommissionAmount", header: "סכום עמלה", accessor: (row) => formatCurrency(row.totalCommissionAmount), accessorKey: "totalCommissionAmount", className: "font-medium" },
  { id: "avgCommissionRate", header: "עמלה ממוצעת", accessor: (row) => formatPercent(row.avgCommissionRate), accessorKey: "avgCommissionRate" },
];

// ============================================================================
// COMPONENT
// ============================================================================

function ReportLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 py-12 text-center">
      <p className="text-destructive">שגיאה בטעינת הנתונים</p>
      <Button variant="outline" onClick={onRetry}>
        נסה שוב
      </Button>
    </div>
  );
}

const REPORT_TABS = ["byBrand", "byPeriod", "bySupplier", "details"] as const;

export default function CommissionsReportPage() {
  const [activeTab, setActiveTab] = useUrlTab(REPORT_TABS, "byBrand");
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: session, isPending } = authClient.useSession();
  const userRole = session ? (session.user as { role?: string })?.role : undefined;

  // Filter state
  const {
    filters,
    updateFilter,
    updatePeriod,
    resetFilters,
    buildQueryString,
    activeFilterCount,
    options,
    setOptions,
  } = useReportFilters({ syncToUrl: true });

  // Redirect if not authenticated or not admin
  useEffect(() => {
    if (!isPending && !session) {
      router.push("/sign-in?redirect=/admin/reports/commissions");
      return;
    }
    if (!isPending && session?.user && userRole !== "super_user" && userRole !== "admin") {
      router.push("/dashboard");
    }
  }, [isPending, session, userRole, router]);

  const queryString = buildQueryString();
  const canView = !!session && (userRole === "super_user" || userRole === "admin");

  const summaryQuery = useQuery({
    ...commissionReportSummaryQuery(queryString),
    enabled: canView,
  });
  const report = summaryQuery.data?.report;
  const isLoading = summaryQuery.isFetching;

  // Every detail row, so search, sort and the row count cover all of them.
  // Loaded behind the summary, so the tab is usually ready when it is opened.
  const isSummaryReady = summaryQuery.isSuccess && !isLoading;
  const detailsQuery = useQuery({
    ...commissionReportDetailsQuery(queryString),
    enabled: canView && (activeTab === "details" || isSummaryReady),
  });

  // Commissions changed between the two reads: bring the summary up to date,
  // once per details answer
  const details = detailsQuery.data?.details;
  const checkedDetails = useRef<typeof details>(undefined);
  const { refetch: refetchSummary } = summaryQuery;
  useEffect(() => {
    if (!report || !details || !isSummaryReady || detailsQuery.isFetching) return;
    if (checkedDetails.current === details) return;
    checkedDetails.current = details;
    if (!reportDetailsMatchSummary(report.summary, details)) refetchSummary();
  }, [report, details, isSummaryReady, detailsQuery.isFetching, refetchSummary]);

  const filterOptions = summaryQuery.data?.filters;
  useEffect(() => {
    if (!filterOptions) return;
    setOptions({
      brands: filterOptions.brands || [],
      suppliers: filterOptions.suppliers || [],
      franchisees: [],
    });
  }, [filterOptions, setOptions]);

  const { error, errorUpdatedAt } = summaryQuery;
  useEffect(() => {
    if (!error) return;
    console.error("Error fetching report:", error);
    toast.error("שגיאה בטעינת הנתונים. נסה שוב.");
  }, [error, errorUpdatedAt]);

  const refreshReport = () => refreshCommissionReport(queryClient, activeTab === "details");

  const handleTabChange = (tab: string) => {
    setActiveTab(tab);
    // The load behind the summary failed unseen: try again before showing an error
    if (tab === "details" && detailsQuery.isError) detailsQuery.refetch();
  };

  // Handle filter reset
  const handleResetFilters = () => {
    resetFilters();
    // Cleared filters change the query key, which fetches on its own
    if (!queryString) refreshReport();
  };

  // Build summary cards
  const summaryCards: SummaryCardData[] = report
    ? [
        {
          title: "סה״כ עמלות",
          value: formatCurrency(report.summary.totalCommissionAmount),
          subtitle: `${report.summary.totalCommissions} רשומות`,
          icon: Coins,
        },
        {
          title: "סה״כ כולל מע״מ",
          value: formatCurrency(report.summary.totalGrossAmount),
          subtitle: `לפני מע״מ: ${formatCurrency(report.summary.totalNetAmount)}`,
          icon: Coins,
        },
        {
          title: "שיעור עמלה ממוצע",
          value: formatPercent(report.summary.avgCommissionRate),
          subtitle: "ממוצע כל העמלות",
          icon: Percent,
        },
        {
          title: "טווח תקופה",
          value:
            report.summary.periodRange.startDate && report.summary.periodRange.endDate
              ? formatDateRange(report.summary.periodRange.startDate, report.summary.periodRange.endDate)
              : "לא זמין",
          subtitle: `הופק: ${formatDateHe(report.summary.generatedAt)}`,
          icon: Calendar,
        },
      ]
    : [];

  if (isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!session) {
    return null;
  }

  return (
    <ReportLayout
      title="דוח עמלות רשת"
      description="סיכום עמלות כולל עם פירוט לפי מותג ותקופה"
      breadcrumbs={[
        { label: "ניהול", href: "/admin" },
        { label: "דוחות", href: "/admin/reports" },
        { label: "עמלות" },
      ]}
      isLoading={isLoading}
      onRefresh={refreshReport}
      actions={
        <ReportExportButton
          endpoints={{
            excel: "/api/commissions/report/export",
            pdf: "/api/commissions/report/export-pdf",
          }}
          queryString={queryString}
          reportType="commission"
          disabled={!report}
        />
      }
    >
      {/* Filters */}
      <ReportFilters
        filters={filters}
        onFilterChange={updateFilter}
        onPeriodChange={updatePeriod}
        onApply={refreshReport}
        onReset={handleResetFilters}
        brands={options.brands}
        suppliers={options.suppliers}
        statusOptions={commissionStatusOptions}
        showPeriodSelector={true}
        showFranchiseeFilter={false}
        isLoading={isLoading}
        activeFilterCount={activeFilterCount}
      />

      {/* Loading State */}
      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      )}

      {/* Error State */}
      {!isLoading && !report && summaryQuery.isError && (
        <ReportLoadError onRetry={refreshReport} />
      )}

      {/* Empty State - No commission records */}
      {!isLoading && report && report.summary.totalCommissions === 0 && (
        <Card className="p-8">
          <div className="flex flex-col items-center text-center">
            <FileSpreadsheet className="mx-auto h-12 w-12 text-muted-foreground" />
            <h3 className="mt-4 text-lg font-semibold">לא נמצאו רשומות עמלות</h3>
            <p className="mt-2 max-w-md text-muted-foreground">
              רשומות עמלות נוצרות לאחר ביצוע הצלבה בתהליך ההתחשבנות.
              <br />
              קבצי ספקים שהועלו זמינים בדוח נפרד.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-4">
              <Button variant="outline" onClick={() => router.push("/admin/reports/supplier-files")}>
                <FileSpreadsheet className="ml-2 h-4 w-4" />
                צפה בנתוני קבצי ספקים
              </Button>
              <Button onClick={() => router.push("/admin/settlement-workflow")}>
                <ArrowLeft className="ml-2 h-4 w-4" />
                עבור לתהליך התחשבנות
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Report Content */}
      {!isLoading && report && report.summary.totalCommissions > 0 && (
        <>
          {/* Summary Cards */}
          <ReportSummaryCards cards={summaryCards} columns={4} />

          {/* Tabs for different views */}
          <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full" dir="rtl">
            <TabsList className="flex w-full gap-1">
              <TabsTrigger value="byBrand" className="flex items-center gap-2">
                <Building2 className="h-4 w-4" />
                לפי מותג
              </TabsTrigger>
              <TabsTrigger value="byPeriod" className="flex items-center gap-2">
                <Calendar className="h-4 w-4" />
                לפי תקופה
              </TabsTrigger>
              <TabsTrigger value="bySupplier" className="flex items-center gap-2">
                <Users className="h-4 w-4" />
                לפי ספק
              </TabsTrigger>
              <TabsTrigger value="details" className="flex items-center gap-2">
                <Store className="h-4 w-4" />
                פירוט מלא
              </TabsTrigger>
            </TabsList>

            {/* By Brand Tab */}
            <TabsContent value="byBrand">
              <Card>
                <CardHeader>
                  <CardTitle>סיכום לפי מותג</CardTitle>
                  <CardDescription>פירוט עמלות מקובץ לפי מותג</CardDescription>
                </CardHeader>
                <CardContent>
                  <ReportDataTable
                    data={report.byBrand}
                    columns={brandColumns}
                    rowKey="brandId"
                    enableSearch={false}
                    enablePagination={false}
                    emptyMessage="אין נתונים להצגה"
                  />
                </CardContent>
              </Card>
            </TabsContent>

            {/* By Period Tab */}
            <TabsContent value="byPeriod">
              <Card>
                <CardHeader>
                  <CardTitle>סיכום לפי תקופה</CardTitle>
                  <CardDescription>פירוט עמלות מקובץ לפי תקופת התחשבנות</CardDescription>
                </CardHeader>
                <CardContent>
                  <ReportDataTable
                    data={report.byPeriod}
                    columns={periodColumns}
                    rowKey={(row) => `${row.periodStartDate}-${row.periodEndDate}`}
                    enableSearch={false}
                    enablePagination={false}
                    emptyMessage="אין נתונים להצגה"
                  />
                </CardContent>
              </Card>
            </TabsContent>

            {/* By Supplier Tab */}
            <TabsContent value="bySupplier">
              <Card>
                <CardHeader>
                  <CardTitle>סיכום לפי ספק</CardTitle>
                  <CardDescription>פירוט עמלות מקובץ לפי ספק</CardDescription>
                </CardHeader>
                <CardContent>
                  <ReportDataTable
                    data={report.bySupplier}
                    columns={supplierColumns}
                    rowKey="supplierId"
                    enablePagination={report.bySupplier.length > 25}
                    emptyMessage="אין נתונים להצגה"
                  />
                </CardContent>
              </Card>
            </TabsContent>

            {/* Details Tab */}
            <TabsContent value="details">
              <Card>
                <CardHeader>
                  <CardTitle>פירוט מלא</CardTitle>
                  <CardDescription>כל רשומות העמלות בפירוט מלא</CardDescription>
                </CardHeader>
                <CardContent>
                  {detailsQuery.isFetching ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                    </div>
                  ) : detailsQuery.isError ? (
                    <ReportLoadError onRetry={() => detailsQuery.refetch()} />
                  ) : details ? (
                    <ReportDataTable
                      data={details}
                      columns={detailColumns}
                      rowKey="id"
                      searchPlaceholder="חיפוש לפי ספק, זכיין או מותג..."
                      emptyMessage="אין נתונים להצגה"
                    />
                  ) : null}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}
    </ReportLayout>
  );
}
