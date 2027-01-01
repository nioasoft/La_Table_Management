import { NextRequest, NextResponse } from "next/server";
import {
  requireAdminOrSuperUser,
  isAuthError,
} from "@/lib/api-middleware";
import {
  getCommissionReportData,
  getCommissionReportDetailRows,
  getCommissionReportOverview,
  getAllBrands,
} from "@/data-access/commissions";
import { getActiveVisibleSuppliers } from "@/data-access/suppliers";
import { commissionFiltersSchema } from "@/lib/validations/report-schemas";

/**
 * GET /api/commissions/report - Get commission report data
 *
 * Query Parameters:
 * - startDate: ISO date string for period start (optional)
 * - endDate: ISO date string for period end (optional)
 * - supplierId: Filter by specific supplier (optional)
 * - brandId: Filter by specific brand (optional)
 * - status: Filter by commission status (optional)
 * - view: "summary" leaves out report.details, "details" returns only the
 *   trimmed detail rows. Without it the full report is returned.
 */
export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAdminOrSuperUser(request);
    if (isAuthError(authResult)) return authResult;

    // Parse query parameters
    const { searchParams } = new URL(request.url);
    const rawFilters = {
      startDate: searchParams.get("startDate") || undefined,
      endDate: searchParams.get("endDate") || undefined,
      supplierId: searchParams.get("supplierId") || undefined,
      franchiseeId: searchParams.get("franchiseeId") || undefined,
      brandId: searchParams.get("brandId") || undefined,
      status: searchParams.get("status") || undefined,
      periodKey: searchParams.get("periodKey") || undefined,
      minAmount: searchParams.get("minAmount") || undefined,
      maxAmount: searchParams.get("maxAmount") || undefined,
    };

    // Validate filters using Zod schema
    const result = commissionFiltersSchema.safeParse(rawFilters);
    if (!result.success) {
      return NextResponse.json(
        { error: "פרמטרים לא תקינים", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const filters = result.data;

    // Format as local date (YYYY-MM-DD) without timezone conversion
    const formatLocalDate = (date: Date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };

    // Convert Date objects to date strings for the data access layer
    const dataAccessFilters = {
      ...filters,
      startDate: filters.startDate ? formatLocalDate(filters.startDate) : undefined,
      endDate: filters.endDate ? formatLocalDate(filters.endDate) : undefined,
    };

    const view = searchParams.get("view");
    if (view === "details") {
      return NextResponse.json({
        details: await getCommissionReportDetailRows(dataAccessFilters),
      });
    }

    // Fetch report data and filter options in parallel
    const [reportData, brands, suppliers] = await Promise.all([
      view === "summary"
        ? getCommissionReportOverview(dataAccessFilters)
        : getCommissionReportData(dataAccessFilters),
      getAllBrands(),
      getActiveVisibleSuppliers(),
    ]);

    return NextResponse.json({
      report: reportData,
      filters: {
        brands: brands.map((b) => ({
          id: b.id,
          nameHe: b.nameHe,
          nameEn: b.nameEn,
        })),
        suppliers: suppliers.map((s) => ({
          id: s.id,
          name: s.name,
          code: s.code,
        })),
        statuses: ["pending", "calculated", "approved", "paid", "cancelled"],
      },
    });
  } catch (error) {
    console.error("Error fetching commission report:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
