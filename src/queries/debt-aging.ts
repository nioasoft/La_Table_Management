import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { CompanyOverview, DebtOverview } from "@/lib/debt-aging/overview";
import type { DebtReminderPreview } from "@/lib/debt-aging/send";
import type { CompanySyncResult } from "@/lib/debt-aging/sync";
import { debtCopy } from "@/lib/debt-aging/copy";
import type { DebtCompanyPatch, DebtSupplierPatch } from "@/schemas/debt-aging";

/** Dates arrive from JSON as ISO strings. */
export type CompanyOverviewDto = Omit<CompanyOverview, "syncedAt"> & { syncedAt: string | null };
export type DebtOverviewDto = Omit<DebtOverview, "companies"> & { companies: CompanyOverviewDto[] };

export const debtAgingKeys = {
  all: ["debt-aging"] as const,
  overview: () => [...debtAgingKeys.all, "overview"] as const,
  preview: (supplierId: string) => [...debtAgingKeys.all, "preview", supplierId] as const,
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (err) {
    console.error("Debt-aging request failed to reach the server", { url, err });
    throw new Error(debtCopy.loadFailed);
  }
  const body: { success?: boolean; data?: T; error?: string } | null = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    console.error("Debt-aging request rejected", { url, status: res.status, error: body?.error });
    throw new Error(body?.error ?? debtCopy.updateFailed);
  }
  return body.data as T;
}

const patchJson = <T>(url: string, payload: unknown) =>
  request<T>(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });

export function useDebtOverview() {
  return useQuery({
    queryKey: debtAgingKeys.overview(),
    queryFn: () => request<DebtOverviewDto>("/api/debt-aging"),
  });
}

/** The reminder one supplier would get today, rendered on the server. Fetched only while the dialog is open. */
export function useDebtReminderPreview(supplierId: string | null) {
  return useQuery({
    queryKey: debtAgingKeys.preview(supplierId ?? ""),
    queryFn: () => request<DebtReminderPreview>(`/api/debt-aging/suppliers/${encodeURIComponent(supplierId ?? "")}/preview`),
    enabled: supplierId !== null,
  });
}

export function useSyncDebts() {
  const queryClient = useQueryClient();
  return useMutation<{ results: CompanySyncResult[] }, Error, void>({
    mutationFn: () => request("/api/debt-aging/sync", { method: "POST" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: debtAgingKeys.all }),
  });
}

export function usePatchDebtCompany() {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, { id: string } & DebtCompanyPatch>({
    mutationFn: ({ id, ...patch }) => patchJson(`/api/debt-aging/companies/${encodeURIComponent(id)}`, patch),
    onSettled: () => queryClient.invalidateQueries({ queryKey: debtAgingKeys.all }),
  });
}

export function usePatchDebtSupplier() {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, { id: string } & DebtSupplierPatch>({
    mutationFn: ({ id, ...patch }) => patchJson(`/api/debt-aging/suppliers/${encodeURIComponent(id)}`, patch),
    onSettled: () => queryClient.invalidateQueries({ queryKey: debtAgingKeys.all }),
  });
}
