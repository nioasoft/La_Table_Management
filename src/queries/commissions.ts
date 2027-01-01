import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { keepPreviousData, queryOptions, useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  CommissionReportDetailRow,
  CommissionReportOverview,
} from "@/data-access/commissions";
import type { FilterOption } from "@/hooks/use-report-filters";

export const commissionKeys = {
  all: ["commissions"] as const,
  lists: () => [...commissionKeys.all, "list"] as const,
  bySupplier: (supplierId: string) => [...commissionKeys.all, "supplier", supplierId] as const,
  byFranchisee: (franchiseeId: string) => [...commissionKeys.all, "franchisee", franchiseeId] as const,
  byBrand: (brandId: string) => [...commissionKeys.all, "brand", brandId] as const,
  invoice: () => [...commissionKeys.all, "invoice"] as const,
  detail: (id: string) => [...commissionKeys.all, "detail", id] as const,
  reportSummaries: () => [...commissionKeys.all, "report", "summary"] as const,
  reportDetails: () => [...commissionKeys.all, "report", "details"] as const,
};

interface CommissionReportResponse {
  report: CommissionReportOverview;
  filters: { brands: FilterOption[]; suppliers: FilterOption[] };
}

const REPORT_TIMEOUT_MS = 30_000;

async function fetchCommissionReport<T>(
  view: "summary" | "details",
  queryString: string,
  signal: AbortSignal
): Promise<T> {
  // fetchWithTimeout drops its timeout when given a signal; here a superseded
  // request has to be cancelled and a dead one still has to time out.
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort);
  const timer = setTimeout(abort, REPORT_TIMEOUT_MS);

  let response: Response;
  try {
    const params = new URLSearchParams(queryString);
    params.set("view", view);
    response = await fetch(`/api/commissions/report?${params}`, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    throw Object.assign(new Error("Failed to fetch report"), { status: response.status });
  }
  return response.json();
}

/** Always loaded fresh on entry or filter change, and kept until then. */
const reportQueryDefaults = {
  staleTime: Infinity,
  gcTime: 0,
  // Offline must fail and show the error, not wait silently.
  networkMode: "always",
  retry: (failureCount: number, error: Error) =>
    failureCount < 1 && ((error as { status?: number }).status ?? 500) >= 500,
} as const;

export const commissionReportSummaryQuery = (queryString: string) =>
  queryOptions({
    ...reportQueryDefaults,
    queryKey: [...commissionKeys.reportSummaries(), queryString],
    queryFn: ({ signal }) =>
      fetchCommissionReport<CommissionReportResponse>("summary", queryString, signal),
    placeholderData: keepPreviousData,
  });

export const commissionReportDetailsQuery = (queryString: string) =>
  queryOptions({
    ...reportQueryDefaults,
    queryKey: [...commissionKeys.reportDetails(), queryString],
    queryFn: ({ signal }) =>
      fetchCommissionReport<{ details: CommissionReportDetailRow[] }>("details", queryString, signal),
    // Comparing every old row with its new one on refresh only costs time
    structuralSharing: false,
  });

/**
 * Reloads the summary, then the details. A details request already under way
 * is dropped, as its rows would predate the new summary.
 */
export async function refreshCommissionReport(queryClient: QueryClient, detailsOpen: boolean) {
  await queryClient.cancelQueries({ queryKey: commissionKeys.reportDetails() });
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: commissionKeys.reportSummaries() }),
    queryClient.invalidateQueries({
      queryKey: commissionKeys.reportDetails(),
      refetchType: detailsOpen ? "active" : "none",
    }),
  ]);
}

/** Whether both answers describe the same commissions (they are separate reads). */
export function reportDetailsMatchSummary(
  summary: CommissionReportOverview["summary"],
  details: CommissionReportDetailRow[]
): boolean {
  let gross = 0;
  let commission = 0;
  for (const row of details) {
    gross += Number(row.grossAmount);
    commission += Number(row.commissionAmount);
  }
  const agorot = (amount: number) => Math.round(amount * 100);
  return (
    details.length === summary.totalCommissions &&
    agorot(gross) === agorot(summary.totalGrossAmount) &&
    agorot(commission) === agorot(summary.totalCommissionAmount)
  );
}

export function useCommissions(params?: { supplierId?: string; franchiseeId?: string; periodStartDate?: string; periodEndDate?: string }) {
  const queryParams = new URLSearchParams();
  if (params?.supplierId) queryParams.set("supplierId", params.supplierId);
  if (params?.franchiseeId) queryParams.set("franchiseeId", params.franchiseeId);
  if (params?.periodStartDate) queryParams.set("periodStartDate", params.periodStartDate);
  if (params?.periodEndDate) queryParams.set("periodEndDate", params.periodEndDate);

  return useQuery({
    queryKey: [...commissionKeys.lists(), params],
    queryFn: async () => {
      const url = `/api/commissions${queryParams.toString() ? `?${queryParams}` : ""}`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error("Failed to fetch commissions");
      return res.json();
    },
  });
}

export function useCommissionsBySupplier(supplierId: string) {
  return useQuery({
    queryKey: commissionKeys.bySupplier(supplierId),
    queryFn: async () => {
      const res = await fetchWithTimeout(`/api/commissions/supplier/${supplierId}`);
      if (!res.ok) throw new Error("Failed to fetch supplier commissions");
      return res.json();
    },
    enabled: !!supplierId,
  });
}

export function useCommissionsByFranchisee(franchiseeId: string) {
  return useQuery({
    queryKey: commissionKeys.byFranchisee(franchiseeId),
    queryFn: async () => {
      const res = await fetchWithTimeout(`/api/commissions/franchisee/${franchiseeId}`);
      if (!res.ok) throw new Error("Failed to fetch franchisee commissions");
      return res.json();
    },
    enabled: !!franchiseeId,
  });
}

export function useCommissionsByBrand(brandId: string) {
  return useQuery({
    queryKey: commissionKeys.byBrand(brandId),
    queryFn: async () => {
      const res = await fetchWithTimeout(`/api/commissions/brand/${brandId}`);
      if (!res.ok) throw new Error("Failed to fetch brand commissions");
      return res.json();
    },
    enabled: !!brandId,
  });
}

export function useInvoiceCommissions() {
  return useQuery({
    queryKey: commissionKeys.invoice(),
    queryFn: async () => {
      const res = await fetchWithTimeout("/api/commissions/invoice");
      if (!res.ok) throw new Error("Failed to fetch invoice commissions");
      return res.json();
    },
  });
}

export function useCreateCommission() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await fetchWithTimeout("/api/commissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create commission");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: commissionKeys.all });
    },
  });
}

export function useUpdateCommission() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Record<string, unknown> }) => {
      const res = await fetchWithTimeout(`/api/commissions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to update commission");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: commissionKeys.all });
    },
  });
}
