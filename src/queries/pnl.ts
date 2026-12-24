import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { PnlCompanyStatus, PnlMovementRow, PnlSettings } from "@/data-access/pnl";
import type { ViewerCompany } from "@/data-access/pnl-publication";
import type { PnlReport } from "@/lib/pnl/build-report";
import { pnlCopy } from "@/lib/pnl/copy";
import type { PnlOverview } from "@/lib/pnl/overview";
import type { RevenueCheck } from "@/lib/pnl/revenue-check";
import type { ReportView } from "@/lib/pnl/months";
import type { PnlCellSetting, PnlOutsideCheck, PnlPublicationChange, PnlSettingsPatch } from "@/schemas/pnl";

/** Dates arrive from JSON as ISO strings. */
export type PnlCompanyDto = Omit<PnlCompanyStatus, "refreshedAt"> & { refreshedAt: string | null };

export interface PnlCompaniesDto {
  companies: PnlCompanyDto[];
  defaultMonth: string;
  canEdit: boolean;
}

/** The report, with what only the office sees around it. */
export type PnlReportDto = PnlReport & {
  /** The month's income against Tabit. null = no turnover to compare with. */
  revenueCheck: RevenueCheck | null;
  /** The sections ticked as checked in outside software. */
  outsideChecks: string[];
  /** null = the month is not approved for its viewers. */
  publication: { publishedAt: string; changed: boolean } | null;
};

export interface ViewerCompaniesDto {
  companies: ViewerCompany[];
}

export interface UserCompaniesDto {
  companies: Array<{ id: string; nameHe: string }>;
  selected: string[];
}

export const pnlKeys = {
  all: ["pnl"] as const,
  access: () => [...pnlKeys.all, "access"] as const,
  companies: () => [...pnlKeys.all, "companies"] as const,
  overview: (month: string) => [...pnlKeys.all, "overview", month] as const,
  company: (companyId: string) => [...pnlKeys.all, "company", companyId] as const,
  report: (companyId: string, month: string, view: ReportView) => [...pnlKeys.company(companyId), "report", month, view] as const,
  movements: (companyId: string, target: MovementsTarget, approvedMonth?: string) =>
    [...pnlKeys.company(companyId), "movements", target, approvedMonth ?? null] as const,
  viewer: () => [...pnlKeys.all, "viewer"] as const,
  viewerReport: (companyId: string, month: string) => [...pnlKeys.viewer(), companyId, month] as const,
  userCompanies: (userId: string) => [...pnlKeys.all, "user-companies", userId] as const,
  settings: (companyId: string) => [...pnlKeys.company(companyId), "settings"] as const,
};

/** What a clicked amount adds up: one account or a whole section, over the column's months. */
export type MovementsTarget = ({ accountKey: string } | { sectionId: string }) & { from: string; to: string };

/** The view as it travels in a query string, for the API and for the page's own URL. */
export const viewParams = ({ span, lastYear, ytd }: ReportView): Record<string, string> => ({
  span,
  lastYear: lastYear ? "1" : "0",
  ytd: ytd ? "1" : "0",
});

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (err) {
    console.error("P&L request failed to reach the server", { url, err });
    throw new Error(pnlCopy.updateFailed);
  }
  const body: { success?: boolean; data?: T; error?: string } | null = await res.json().catch(() => null);
  if (!res.ok || !body?.success) {
    console.error("P&L request rejected", { url, status: res.status });
    // Auth refusals carry an English code; everything the feature itself answers is Hebrew.
    throw new Error(res.status === 401 || res.status === 403 ? pnlCopy.noAccess : (body?.error ?? pnlCopy.updateFailed));
  }
  return body.data as T;
}

const viewerUrl = (companyId: string, path: string) => `/api/pnl/viewer/companies/${encodeURIComponent(companyId)}/${path}`;
const userCompaniesUrl = (userId: string) => `/api/users/${encodeURIComponent(userId)}/pnl-companies`;
const companyUrl = (companyId: string, path: string) => `/api/pnl/companies/${encodeURIComponent(companyId)}/${path}`;

const sendJson = <T>(method: "POST" | "PATCH" | "PUT", url: string, payload: unknown) =>
  request<T>(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });

export const exportUrl = (companyId: string, month: string) => companyUrl(companyId, `export?month=${month}`);

/** The approved copy, for a view-only user. */
export const viewerExportUrl = (companyId: string, month: string) => viewerUrl(companyId, `export?month=${month}`);

/** For the sidebar: whether to show the module at all. */
export function usePnlAccess(enabled: boolean) {
  return useQuery({
    queryKey: pnlKeys.access(),
    queryFn: () => request<{ view: boolean; edit: boolean }>("/api/pnl/access"),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function usePnlCompanies() {
  return useQuery({ queryKey: pnlKeys.companies(), queryFn: () => request<PnlCompaniesDto>("/api/pnl/companies") });
}

export function usePnlReport(companyId: string | null, month: string | null, view: ReportView) {
  return useQuery({
    queryKey: pnlKeys.report(companyId ?? "", month ?? "", view),
    queryFn: () => request<PnlReportDto>(companyUrl(companyId ?? "", `report?${new URLSearchParams({ month: month ?? "", ...viewParams(view) }).toString()}`)),
    enabled: companyId !== null && month !== null,
  });
}

/** Always read again on opening: refreshes and corrections happen on the report screen. */
export function usePnlOverview(month: string) {
  return useQuery({
    queryKey: pnlKeys.overview(month),
    queryFn: () => request<PnlOverview>(`/api/pnl/overview?month=${month}`),
    staleTime: 0,
    refetchOnMount: "always",
  });
}

/** `approvedMonth`: from that month's approved copy, for a view-only user. Without it, from the ledger. */
export function usePnlMovements(companyId: string, target: MovementsTarget, approvedMonth?: string) {
  const params = new URLSearchParams({ ...target, ...(approvedMonth && { month: approvedMonth }) }).toString();
  return useQuery({
    queryKey: pnlKeys.movements(companyId, target, approvedMonth),
    queryFn: () => request<PnlMovementRow[]>((approvedMonth ? viewerUrl : companyUrl)(companyId, `movements?${params}`)),
  });
}

/** For a view-only user: their restaurants, each with its approved months. */
export function useViewerCompanies() {
  return useQuery({ queryKey: pnlKeys.viewer(), queryFn: () => request<ViewerCompaniesDto>("/api/pnl/viewer") });
}

export function useViewerReport(companyId: string, month: string) {
  return useQuery({
    queryKey: pnlKeys.viewerReport(companyId, month),
    queryFn: () => request<PnlReport>(viewerUrl(companyId, `report?month=${month}`)),
  });
}

/** Approves a month for its viewers, or hides it from them again. */
export function useSavePublication(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, PnlPublicationChange>({
    mutationFn: (change) => sendJson("PUT", companyUrl(companyId, "publication"), change),
    onSettled: () => queryClient.invalidateQueries({ queryKey: pnlKeys.company(companyId) }),
  });
}

/** For the users screen: which restaurants a view-only user sees. */
export function useUserCompanies(userId: string) {
  return useQuery({ queryKey: pnlKeys.userCompanies(userId), queryFn: () => request<UserCompaniesDto>(userCompaniesUrl(userId)) });
}

export function useSaveUserCompanies(userId: string) {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, string[]>({
    mutationFn: (companyIds) => sendJson("PUT", userCompaniesUrl(userId), { companyIds }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: pnlKeys.userCompanies(userId) }),
  });
}

export function usePnlSettings(companyId: string) {
  return useQuery({
    queryKey: pnlKeys.settings(companyId),
    queryFn: () => request<PnlSettings>(companyUrl(companyId, "settings")),
  });
}

/** Re-reads one company from Hashavshevet. A failure also changes the company's status, so both outcomes reload. */
export function useRefreshCompany() {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, { companyId: string; month: string }>({
    mutationFn: ({ companyId, month }) => sendJson("POST", companyUrl(companyId, "refresh"), { month }),
    onSettled: (_data, _error, { companyId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: pnlKeys.companies() }),
        queryClient.invalidateQueries({ queryKey: pnlKeys.company(companyId) }),
      ]),
  });
}

/** Saves a manual amount, "checked" or a note on one amount, and reloads the report around it. */
export function useSavePnlCell(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, PnlCellSetting>({
    mutationFn: (cell) => sendJson("PUT", companyUrl(companyId, "cells"), cell),
    onSettled: () => queryClient.invalidateQueries({ queryKey: pnlKeys.company(companyId) }),
  });
}

export function useSaveOutsideCheck(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, PnlOutsideCheck>({
    mutationFn: (check) => sendJson("PUT", companyUrl(companyId, "outside-check"), check),
    onSettled: () => queryClient.invalidateQueries({ queryKey: pnlKeys.company(companyId) }),
  });
}

export function useSavePnlSetting(companyId: string) {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, PnlSettingsPatch>({
    mutationFn: (patch) => sendJson("PATCH", companyUrl(companyId, "settings"), patch),
    onSettled: () => queryClient.invalidateQueries({ queryKey: pnlKeys.company(companyId) }),
  });
}
