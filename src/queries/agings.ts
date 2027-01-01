import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { agingCopy } from "@/lib/agings/copy";
import type { AgingEmail } from "@/lib/agings/emails";
import type { CompanyTotals, CustomersOverview, IntercompanyOverview, SuppliersOverview } from "@/lib/agings/overview";
import type { AgingSyncResult } from "@/lib/agings/sync";
import type { AgingKind, AgingReportKind } from "@/lib/agings/types";
import type { AgingAccountPatch, AgingClientPatch, AgingCompanyPatch, AgingSettingsPatch } from "@/schemas/agings";

/** Dates arrive from JSON as ISO strings. */
export type AgingCompanyDto = Omit<CompanyTotals, "syncedAt"> & { syncedAt: string | null };
type Dto<T> = Omit<T, "companies"> & { companies: AgingCompanyDto[] };

export type CustomersDto = Dto<CustomersOverview>;
export type SuppliersDto = Dto<SuppliersOverview>;
export type IntercompanyDto = Dto<IntercompanyOverview>;

interface DtoByKind {
  customers: CustomersDto;
  suppliers: SuppliersDto;
  intercompany: IntercompanyDto;
}

export const agingKeys = {
  all: ["agings"] as const,
  kind: (kind: AgingKind) => [...agingKeys.all, kind] as const,
  client: (id: string) => [...agingKeys.all, "client", id] as const,
  preview: (kind: AgingKind, id: string) => [...agingKeys.kind(kind), "preview", id] as const,
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (err) {
    console.error("Aging request failed to reach the server", { url, err });
    throw new Error(agingCopy.loadFailed);
  }
  const body: { success?: boolean; data?: T; error?: string } | null = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    console.error("Aging request rejected", { url, status: res.status, error: body?.error });
    throw new Error(body?.error ?? agingCopy.updateFailed);
  }
  return body.data as T;
}

const sendJson = <T>(method: "PATCH" | "POST", url: string, payload: unknown) =>
  request<T>(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });

export function useAging<K extends AgingKind>(kind: K, enabled = true) {
  return useQuery({
    queryKey: agingKeys.kind(kind),
    queryFn: () => request<DtoByKind[K]>(`/api/agings/${kind}`),
    enabled,
  });
}

/** Fetched only while the dialog is open. */
export function useAgingPreview(kind: AgingKind, id: string | null) {
  return useQuery({
    queryKey: agingKeys.preview(kind, id ?? ""),
    queryFn: () => request<AgingEmail>(`/api/agings/${kind}/preview?id=${encodeURIComponent(id ?? "")}`),
    enabled: id !== null,
    retry: false,
  });
}

export function useClientPaymentEmail(clientId: string) {
  return useQuery({
    queryKey: agingKeys.client(clientId),
    queryFn: () => request<{ paymentEmail: string | null }>(`/api/agings/clients/${encodeURIComponent(clientId)}`),
  });
}

function useAgingMutation<V, R = unknown>(mutationFn: (variables: V) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation<R, Error, V>({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: agingKeys.all }),
  });
}

export const useSyncAgingCompany = (kind: AgingKind) =>
  useAgingMutation((companyId: string) => sendJson<AgingSyncResult>("POST", `/api/agings/${kind}/sync`, { companyId }));

export const usePatchAgingCompany = (kind: AgingKind) =>
  useAgingMutation(({ id, ...patch }: { id: string } & AgingCompanyPatch) =>
    sendJson("PATCH", `/api/agings/${kind}/companies/${encodeURIComponent(id)}`, patch)
  );

export const usePatchAgingAccount = (kind: AgingKind) =>
  useAgingMutation((patch: AgingAccountPatch) => sendJson("PATCH", `/api/agings/${kind}/accounts`, patch));

export const usePatchAgingClient = () =>
  useAgingMutation(({ id, ...patch }: { id: string } & AgingClientPatch) =>
    sendJson("PATCH", `/api/agings/clients/${encodeURIComponent(id)}`, patch)
  );

export const usePatchAgingSettings = (kind: AgingReportKind) =>
  useAgingMutation((patch: AgingSettingsPatch) => sendJson("PATCH", `/api/agings/${kind}/settings`, patch));
